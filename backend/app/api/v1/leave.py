from datetime import date, timedelta
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import false, func
from app.core.database import get_db
from app.core.dependencies import get_current_user, require_manager
from app.core.tenancy import require_company_manager
from app.core.demo_data import DEMO_USER_EMAILS
from app.models.user import ManagerApprovalStatus, User, UserRole
from app.models.leave import LeaveRequest, LeaveStatus
from app.models.task import Task, TaskStatus
from app.models.project import Project, ProjectMember, ProjectStatus
from app.models.audit import AuditEvent
from app.models.notification import Notification
from app.schemas.leave import (
    LeaveProjectCoverage,
    LeaveRequestCreate,
    LeaveReviewRecommendation,
    LeaveReviewRequest,
    LeaveRequestOut,
)

from app.models.risk import RiskTrigger
from app.services.risk_service import project_ids_for_user, recompute_many
from app.services.realtime import realtime_manager

router = APIRouter(tags=["Leave Management & Availability"])


@router.get("/leave-requests", response_model=List[LeaveRequestOut])
def list_leave_requests(
    user_id: Optional[int] = None,
    status_filter: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(LeaveRequest)
    if current_user.role == UserRole.MANAGER.value:
        query = query.join(User, User.id == LeaveRequest.user_id)
        if current_user.company_id is None:
            query = query.filter(false())
        else:
            query = query.filter(User.company_id == current_user.company_id)
        if user_id:
            query = query.filter(LeaveRequest.user_id == user_id)
    else:
        query = query.filter(LeaveRequest.user_id == current_user.id)

    if status_filter:
        query = query.filter(LeaveRequest.status == status_filter)

    leaves = query.order_by(LeaveRequest.start_date.desc()).all()
    return [LeaveRequestOut.model_validate(l) for l in leaves]


@router.get(
    "/leave-requests/{leave_id}/recommendation",
    response_model=LeaveReviewRecommendation,
)
def recommend_leave_request(
    leave_id: int,
    current_user: User = Depends(require_manager),
    db: Session = Depends(get_db),
):
    leave = db.query(LeaveRequest).filter(LeaveRequest.id == leave_id).first()
    if leave is None:
        raise HTTPException(status_code=404, detail="Leave request not found.")
    require_company_manager(current_user, leave.user.company_id)

    today = date.today()
    projects_excluded = [ProjectStatus.COMPLETED.value, ProjectStatus.ARCHIVED.value]
    open_tasks = (
        db.query(Task)
        .join(Project, Project.id == Task.project_id)
        .filter(
            Task.assignee_id == leave.user_id,
            Task.status != TaskStatus.COMPLETED.value,
            Task.start_date <= leave.end_date,
            Project.company_id == current_user.company_id,
            Project.status.notin_(projects_excluded),
        )
        .order_by(Task.due_date, Task.id)
        .all()
    )
    remaining_hours = round(sum(
        max(0.0, float(task.estimated_hours or 0) * (1 - min(max(task.progress_pct or 0, 0), 100) / 100))
        for task in open_tasks
    ), 1)
    high_priority_due_tasks = [
        task for task in open_tasks
        if task.priority in {"HIGH", "CRITICAL"} and task.due_date <= leave.end_date
    ]

    project_ids = sorted({task.project_id for task in open_tasks})
    projects = (
        db.query(Project)
        .filter(
            Project.id.in_(project_ids),
            Project.company_id == current_user.company_id,
        )
        .all()
        if project_ids
        else []
    )
    project_member_ids = {project.id: {project.manager_id} for project in projects}
    for member in (
        db.query(ProjectMember)
        .filter(ProjectMember.project_id.in_(project_ids))
        .all()
        if project_ids
        else []
    ):
        project_member_ids.setdefault(member.project_id, set()).add(member.user_id)

    all_teammate_ids = {
        user_id
        for member_ids in project_member_ids.values()
        for user_id in member_ids
        if user_id != leave.user_id
    }
    approved_teammate_ids = set()
    if all_teammate_ids:
        approved_teammate_ids = {
            user.id
            for user in db.query(User).filter(
                User.id.in_(all_teammate_ids),
                User.company_id == current_user.company_id,
                User.approval_status == ManagerApprovalStatus.APPROVED.value,
                User.role.in_([UserRole.MANAGER.value, UserRole.EMPLOYEE.value]),
            )
        }

    approved_teammates_on_leave = set()
    pending_leave_counts: dict[int, int] = {}
    pending_team_leave_ids: set[int] = set()
    if approved_teammate_ids:
        teammate_leaves = db.query(LeaveRequest).filter(
            LeaveRequest.user_id.in_(approved_teammate_ids),
            LeaveRequest.start_date <= leave.end_date,
            LeaveRequest.end_date >= leave.start_date,
            LeaveRequest.status.in_([
                LeaveStatus.APPROVED.value,
                LeaveStatus.PENDING.value,
            ]),
        ).all()
        for teammate_leave in teammate_leaves:
            if teammate_leave.status == LeaveStatus.APPROVED.value:
                approved_teammates_on_leave.add(teammate_leave.user_id)
            elif teammate_leave.status == LeaveStatus.PENDING.value:
                pending_team_leave_ids.add(teammate_leave.id)
                pending_leave_counts[teammate_leave.user_id] = (
                    pending_leave_counts.get(teammate_leave.user_id, 0) + 1
                )

    task_counts_by_project: dict[int, int] = {}
    for task in open_tasks:
        task_counts_by_project[task.project_id] = task_counts_by_project.get(task.project_id, 0) + 1

    project_coverage = []
    for project in projects:
        active_teammates = project_member_ids[project.id] & approved_teammate_ids
        project_coverage.append(LeaveProjectCoverage(
            project_id=project.id,
            project_name=project.name,
            open_tasks=task_counts_by_project.get(project.id, 0),
            available_teammates=len(active_teammates - approved_teammates_on_leave),
            overlapping_pending_leaves=sum(
                pending_leave_counts.get(user_id, 0)
                for user_id in active_teammates
            ),
        ))

    existing_approved_leave = db.query(LeaveRequest.id).filter(
        LeaveRequest.user_id == leave.user_id,
        LeaveRequest.id != leave.id,
        LeaveRequest.status == LeaveStatus.APPROVED.value,
        LeaveRequest.start_date <= leave.end_date,
        LeaveRequest.end_date >= leave.start_date,
    ).first()

    requested_workdays = sum(
        1
        for offset in range((leave.end_date - leave.start_date).days + 1)
        if (leave.start_date + timedelta(days=offset)).weekday() < 5
    )
    reasons = []
    if existing_approved_leave:
        reasons.append("This employee already has approved leave overlapping the requested dates.")
    if leave.start_date < today:
        reasons.append("The requested period includes dates in the past; check the applicable leave policy.")
    if high_priority_due_tasks:
        reasons.append(
            f"{len(high_priority_due_tasks)} open high- or critical-priority task(s) "
            "are due during or before the leave period."
        )
    uncovered_projects = [
        project for project in project_coverage
        if project.open_tasks > 0 and project.available_teammates == 0
    ]
    for project in uncovered_projects:
        reasons.append(
            f"{project.project_name} has {project.open_tasks} open task(s) and no "
            "other approved project teammate without overlapping approved leave."
        )
    pending_team_leaves = len(pending_team_leave_ids)
    if pending_team_leaves and any(
        project.open_tasks > 0 and project.available_teammates <= 1
        for project in project_coverage
    ):
        reasons.append(
            f"{pending_team_leaves} other pending leave request(s) overlap an affected "
            "project team; recheck coverage if they are approved."
        )

    if not reasons:
        if open_tasks:
            reasons.append(
                f"{len(open_tasks)} open task(s) remain ({remaining_hours:g} estimated "
                "hours), with no high-priority deadline or known coverage conflict."
            )
        else:
            reasons.append(
                "No incomplete tasks assigned to this employee are scheduled to start "
                "on or before the end of the requested leave period."
            )
        reasons.append(
            "Leave balance, notice requirements, and company policy are not available "
            "in this workload check and should be considered separately."
        )

    recommendation = "REVIEW" if (
        existing_approved_leave
        or leave.start_date < today
        or high_priority_due_tasks
        or uncovered_projects
        or (
            pending_team_leaves
            and any(
                project.open_tasks > 0 and project.available_teammates <= 1
                for project in project_coverage
            )
        )
    ) else "APPROVE"

    return LeaveReviewRecommendation(
        recommendation=recommendation,
        summary=(
            "Review work coverage before deciding."
            if recommendation == "REVIEW"
            else "No workload-related blocker was found; approval appears reasonable."
        ),
        reasons=reasons,
        requested_workdays=requested_workdays,
        open_task_count=len(open_tasks),
        remaining_hours=remaining_hours,
        high_priority_due_tasks=len(high_priority_due_tasks),
        project_coverage=project_coverage,
    )


@router.post("/leave-requests", response_model=LeaveRequestOut, status_code=status.HTTP_201_CREATED)
def submit_leave_request(
    data: LeaveRequestCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if data.end_date < data.start_date:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="End date cannot be prior to start date")

    leave = LeaveRequest(
        user_id=current_user.id,
        start_date=data.start_date,
        end_date=data.end_date,
        reason=data.reason,
        status=LeaveStatus.PENDING.value
    )
    db.add(leave)
    db.commit()
    db.refresh(leave)

    # Notify managers of the requester's own company only.
    managers = [] if current_user.company_id is None else db.query(User).filter(
        User.company_id == current_user.company_id,
        User.role == UserRole.MANAGER.value,
        User.approval_status == ManagerApprovalStatus.APPROVED.value,
    ).all()
    for mgr in managers:
        notif = Notification(
            user_id=mgr.id,
            title=f"Leave Request from {current_user.full_name}",
            message=f"{current_user.full_name} requested leave from {leave.start_date} to {leave.end_date}.",
            link="/manager/leave"
        )
        db.add(notif)
    db.commit()
    if current_user.company_id is not None:
        realtime_manager.publish_to_company(
            current_user.company_id,
            "LEAVE_REQUEST_CREATED",
            {"leave_id": leave.id},
        )

    return LeaveRequestOut.model_validate(leave)


@router.put("/leave-requests/{leave_id}/review", response_model=LeaveRequestOut)
def review_leave_request(
    leave_id: int,
    data: LeaveReviewRequest,
    current_user: User = Depends(require_manager),
    db: Session = Depends(get_db)
):
    leave = db.query(LeaveRequest).filter(LeaveRequest.id == leave_id).first()
    if not leave:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Leave request not found")
    require_company_manager(current_user, leave.user.company_id)

    leave.status = data.status
    leave.reviewed_by = current_user.id
    leave.reviewed_at = func.now()
    leave.decision_notes = data.decision_notes

    # Find affected active tasks for this user
    affected_tasks_query = db.query(Task).join(Project, Project.id == Task.project_id).filter(
        Task.assignee_id == leave.user_id,
        Task.status != TaskStatus.COMPLETED.value,
        Task.due_date >= leave.start_date,
        Task.start_date <= leave.end_date
    )
    affected_tasks_query = affected_tasks_query.filter(
        Project.company_id == current_user.company_id
    )
    affected_tasks = affected_tasks_query.all()

    # Notify requester
    notif = Notification(
        user_id=leave.user_id,
        title=f"Leave Request {data.status}",
        message=f"Your leave request for {leave.start_date} to {leave.end_date} has been {data.status.lower()} by {current_user.full_name}." + 
                (f" Notes: {data.decision_notes}" if data.decision_notes else ""),
        link="/employee/leave"
    )
    db.add(notif)

    # If approved and tasks are affected, write audit event for primary project
    if data.status == LeaveStatus.APPROVED.value and affected_tasks:
        for t in affected_tasks:
            audit = AuditEvent(
                project_id=t.project_id,
                actor_id=current_user.id,
                event_type="LEAVE_APPROVED_IMPACT",
                description=f"Approved leave for {leave.user.full_name} impacts Task '{t.title}' ({t.start_date} to {t.due_date}).",
                metadata_json={
                    "leave_id": leave.id,
                    "task_id": t.id,
                    "assignee_id": leave.user_id
                }
            )
            db.add(audit)

    # Availability changed: rescore every project this person works on.
    db.flush()
    recompute_many(
        db,
        project_ids_for_user(db, leave.user_id),
        RiskTrigger.LEAVE_CHANGE.value,
        trigger_ref_id=leave.id,
        actor_id=current_user.id,
    )
    db.commit()
    db.refresh(leave)
    return LeaveRequestOut.model_validate(leave)


@router.get("/team-availability")
def get_team_availability(
    current_user: User = Depends(require_manager),
    db: Session = Depends(get_db)
):
    """Calculates team workload, active allocations, and approved absences."""
    users_query = db.query(User).filter(~User.email.in_(DEMO_USER_EMAILS))
    if current_user.company_id is None:
        return []
    users_query = users_query.filter(User.company_id == current_user.company_id)
    users = users_query.all()
    today = date.today()

    availability_list = []
    for u in users:
        # Active tasks
        active_tasks_query = db.query(Task).join(Project, Project.id == Task.project_id).filter(
            Task.assignee_id == u.id,
            Task.status != TaskStatus.COMPLETED.value
        )
        active_tasks_query = active_tasks_query.filter(
            Project.company_id == current_user.company_id
        )
        active_tasks = active_tasks_query.all()

        total_rem_hours = sum(t.estimated_hours * (1.0 - t.progress_pct / 100.0) for t in active_tasks)

        # Approved leaves
        approved_leaves = db.query(LeaveRequest).filter(
            LeaveRequest.user_id == u.id,
            LeaveRequest.status == LeaveStatus.APPROVED.value,
            LeaveRequest.end_date >= today
        ).all()

        # Check if currently on leave today
        on_leave_today = any(l.start_date <= today <= l.end_date for l in approved_leaves)

        availability_list.append({
            "user": {
                "id": u.id,
                "full_name": u.full_name,
                "email": u.email,
                "role": u.role,
                "avatar_url": u.avatar_url
            },
            "active_task_count": len(active_tasks),
            "total_remaining_hours": round(total_rem_hours, 1),
            "capacity_status": "OVERLOADED" if total_rem_hours > 45 else ("OPTIMAL" if total_rem_hours > 15 else "AVAILABLE"),
            "is_on_leave_today": on_leave_today,
            "upcoming_leaves": [
                {
                    "id": l.id,
                    "start_date": str(l.start_date),
                    "end_date": str(l.end_date),
                    "reason": l.reason
                } for l in approved_leaves
            ]
        })

    return availability_list
