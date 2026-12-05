"""Company Addition Request API with manager-specific WhatsApp, SMS & FCM notifications."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import List
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.core.company_access import is_company_admin, record_company_event
from app.core.database import get_db
from app.core.dependencies import get_current_user, require_manager
from app.models.company import Company
from app.models.company_access import CompanyAdmin, CompanyAdminGrantReason, CompanyAdminStatus
from app.models.company_notifications import (
    CompanyAdditionRequest,
    NotificationDeviceToken,
)
from app.models.notification import Notification
from app.models.user import ManagerApprovalStatus, User, UserRole
from app.schemas.company_notifications import (
    CompanyAdditionRequestCreate,
    CompanyAdditionRequestDecision,
    CompanyAdditionRequestOut,
    CompanyRequestManagerOption,
    NotificationDeliveryLogOut,
)
from app.services.notification_dispatcher import (
    build_company_request_links,
    dispatch_company_addition_request_notifications,
    push_fcm_best_effort,
)
from app.services.realtime import realtime_manager

router = APIRouter(prefix="/company-requests", tags=["Company Requests"])


def _serialize_request(item: CompanyAdditionRequest) -> CompanyAdditionRequestOut:
    web_url, android_link = build_company_request_links(item.id)
    return CompanyAdditionRequestOut(
        id=item.id,
        requester_id=item.requester_id,
        assigned_manager_id=item.assigned_manager_id,
        company_name=item.company_name,
        industry=item.industry,
        company_website=item.company_website,
        justification=item.justification,
        requester_notes=item.requester_notes,
        status=item.status,
        reviewed_by=item.reviewed_by,
        reviewed_at=item.reviewed_at,
        review_notes=item.review_notes,
        created_company_id=item.created_company_id,
        created_company_join_code=(
            item.created_company.join_code if item.created_company is not None else None
        ),
        action_web_url=web_url,
        action_android_link=android_link,
        created_at=item.created_at,
        updated_at=item.updated_at,
        requester=item.requester,
        requester_phone=item.requester.phone_number if item.requester else None,
        assigned_manager=item.assigned_manager,
        deliveries=[
            NotificationDeliveryLogOut.model_validate(d)
            for d in sorted(item.deliveries or [], key=lambda d: d.id)
        ],
    )


@router.get("/managers", response_model=List[CompanyRequestManagerOption])
def list_eligible_managers(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List approved managers in the caller's company who can receive company requests."""
    if current_user.company_id is None:
        return []

    managers = (
        db.query(User)
        .filter(
            User.company_id == current_user.company_id,
            User.role == UserRole.MANAGER.value,
            User.approval_status == ManagerApprovalStatus.APPROVED.value,
        )
        .order_by(User.full_name, User.id)
        .all()
    )
    manager_ids = [m.id for m in managers]
    push_user_ids = {
        row[0]
        for row in (
            db.query(NotificationDeviceToken.user_id)
            .filter(
                NotificationDeviceToken.user_id.in_(manager_ids),
                NotificationDeviceToken.is_active.is_(True),
            )
            .all()
        )
    } if manager_ids else set()

    return [
        CompanyRequestManagerOption(
            id=mgr.id,
            full_name=mgr.full_name,
            email=mgr.email,
            designation=mgr.designation,
            has_phone=bool(mgr.phone_number),
            has_android_push=mgr.id in push_user_ids,
        )
        for mgr in managers
    ]


@router.post("", response_model=CompanyAdditionRequestOut, status_code=status.HTTP_201_CREATED)
def submit_company_addition_request(
    data: CompanyAdditionRequestCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Submit a request to add a new company and notify the assigned manager across channels."""
    if current_user.company_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You must belong to an organization before submitting a company request.",
        )

    manager = (
        db.query(User)
        .filter(
            User.id == data.assigned_manager_id,
            User.company_id == current_user.company_id,
            User.role == UserRole.MANAGER.value,
            User.approval_status == ManagerApprovalStatus.APPROVED.value,
        )
        .first()
    )
    if manager is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assigned manager was not found in your organization.",
        )

    req = CompanyAdditionRequest(
        requester_id=current_user.id,
        requester_company_id=current_user.company_id,
        assigned_manager_id=manager.id,
        company_name=data.company_name,
        industry=data.industry,
        company_website=data.company_website,
        justification=data.justification,
        requester_notes=data.requester_notes,
        status="PENDING",
    )
    db.add(req)
    db.flush()

    dispatch_company_addition_request_notifications(
        db=db,
        company_request=req,
        requester=current_user,
        manager=manager,
    )
    db.commit()

    saved = (
        db.query(CompanyAdditionRequest)
        .options(
            joinedload(CompanyAdditionRequest.requester),
            joinedload(CompanyAdditionRequest.assigned_manager),
            joinedload(CompanyAdditionRequest.created_company),
            joinedload(CompanyAdditionRequest.deliveries),
        )
        .filter(CompanyAdditionRequest.id == req.id)
        .one()
    )
    realtime_manager.publish_to_company(
        current_user.company_id,
        "COMPANY_REQUEST_CREATED",
        {"request_id": saved.id, "assigned_manager_id": manager.id},
    )
    return _serialize_request(saved)


@router.get("", response_model=List[CompanyAdditionRequestOut])
def list_company_addition_requests(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List company addition requests visible to the signed-in user."""
    query = db.query(CompanyAdditionRequest).options(
        joinedload(CompanyAdditionRequest.requester),
        joinedload(CompanyAdditionRequest.assigned_manager),
        joinedload(CompanyAdditionRequest.created_company),
        joinedload(CompanyAdditionRequest.deliveries),
    )

    if current_user.role == UserRole.MANAGER.value:
        is_admin = (
            current_user.company_id is not None
            and is_company_admin(db, current_user, current_user.company_id)
        )
        if is_admin:
            query = query.filter(
                (CompanyAdditionRequest.assigned_manager_id == current_user.id)
                | (CompanyAdditionRequest.requester_company_id == current_user.company_id)
                | (CompanyAdditionRequest.requester_id == current_user.id)
            )
        else:
            query = query.filter(
                (CompanyAdditionRequest.assigned_manager_id == current_user.id)
                | (CompanyAdditionRequest.requester_id == current_user.id)
            )
    else:
        query = query.filter(CompanyAdditionRequest.requester_id == current_user.id)

    items = query.order_by(CompanyAdditionRequest.created_at.desc(), CompanyAdditionRequest.id.desc()).all()
    return [_serialize_request(item) for item in items]


@router.post("/{request_id}/decision", response_model=CompanyAdditionRequestOut)
def decide_company_addition_request(
    request_id: int,
    data: CompanyAdditionRequestDecision,
    current_user: User = Depends(require_manager),
    db: Session = Depends(get_db),
):
    """Approve or reject a company addition request as its assigned manager."""
    req = (
        db.query(CompanyAdditionRequest)
        .options(
            joinedload(CompanyAdditionRequest.requester),
            joinedload(CompanyAdditionRequest.assigned_manager),
            joinedload(CompanyAdditionRequest.created_company),
            joinedload(CompanyAdditionRequest.deliveries),
        )
        .filter(CompanyAdditionRequest.id == request_id)
        .first()
    )
    if req is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Company request not found.")

    same_company_admin = (
        current_user.company_id is not None
        and req.requester_company_id == current_user.company_id
        and is_company_admin(db, current_user, current_user.company_id)
    )
    if req.assigned_manager_id != current_user.id and not same_company_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the assigned manager can review this company request.",
        )
    if req.status != "PENDING":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"This request has already been {req.status.lower()}.",
        )

    now = datetime.now(timezone.utc).replace(tzinfo=None)
    req.reviewed_by = current_user.id
    req.reviewed_at = now
    req.review_notes = data.review_notes

    if data.decision == "APPROVE":
        while True:
            join_code = uuid4().hex[:8].upper()
            if not db.query(Company.id).filter(Company.join_code == join_code).first():
                break
        company = Company(name=req.company_name, join_code=join_code)
        db.add(company)
        db.flush()
        db.add(
            CompanyAdmin(
                company_id=company.id,
                user_id=current_user.id,
                status=CompanyAdminStatus.ACTIVE.value,
                grant_reason=CompanyAdminGrantReason.COMPANY_CREATION.value,
                granted_by=current_user.id,
            )
        )
        record_company_event(db, company.id, current_user.id, "COMPANY_CREATED", {
            "name": company.name,
            "from_request_id": req.id,
            "requested_by": req.requester_id,
        })
        req.status = "APPROVED"
        req.created_company_id = company.id
        notif_title = f"Company Request Approved: {req.company_name}"
        notif_msg = (
            f"{current_user.full_name} approved your request to add '{req.company_name}'. "
            f"Company code: {join_code}."
        )
    else:
        req.status = "REJECTED"
        notif_title = f"Company Request Declined: {req.company_name}"
        notif_msg = (
            f"{current_user.full_name} declined your request to add '{req.company_name}'."
            + (f" Notes: {data.review_notes}" if data.review_notes else "")
        )

    emp_link = (
        "/manager/company-requests"
        if req.requester and req.requester.role == UserRole.MANAGER.value
        else "/employee/company-requests"
    )
    db.add(
        Notification(
            user_id=req.requester_id,
            type="COMPANY_ADDITION_DECISION",
            title=notif_title,
            message=notif_msg,
            link=emp_link,
        )
    )
    db.flush()
    push_fcm_best_effort(db, req.requester_id, notif_title, notif_msg, emp_link)
    db.commit()

    realtime_manager.publish_to_user(
        req.requester_id,
        "COMPANY_REQUEST_DECIDED",
        {"request_id": req.id, "status": req.status},
    )
    if req.requester_company_id is not None:
        realtime_manager.publish_to_company(
            req.requester_company_id,
            "COMPANY_REQUEST_DECIDED",
            {"request_id": req.id, "status": req.status},
        )

    db.refresh(req)
    return _serialize_request(req)
