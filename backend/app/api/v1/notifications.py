from datetime import datetime, timezone
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.company_notifications import (
    NotificationDeviceToken,
)
from app.models.notification import Notification
from app.models.user import User
from app.schemas.audit import NotificationOut
from app.schemas.company_notifications import (
    ChannelConfigStatus,
    DeviceTokenOut,
    DeviceTokenRegister,
    NotificationPreferencesOut,
    NotificationPreferencesUpdate,
)
from app.services.notification_dispatcher import (
    channel_configuration_status,
    get_or_create_preferences,
)

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("", response_model=List[NotificationOut])
def get_user_notifications(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notifs = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc())
        .limit(50)
        .all()
    )
    return [NotificationOut.model_validate(n) for n in notifs]


@router.put("/{notification_id}/read", response_model=NotificationOut)
def mark_notification_read(
    notification_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = (
        db.query(Notification)
        .filter(
            Notification.id == notification_id,
            Notification.user_id == current_user.id,
        )
        .first()
    )
    if not notif:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found",
        )

    notif.is_read = True
    db.commit()
    db.refresh(notif)
    return NotificationOut.model_validate(notif)


@router.put("/read-all")
def mark_all_notifications_read(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(Notification).filter(
        Notification.user_id == current_user.id,
        Notification.is_read == False,
    ).update({"is_read": True})
    db.commit()
    return {"message": "All notifications marked as read"}


@router.get("/preferences", response_model=NotificationPreferencesOut)
def get_notification_preferences(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    pref = get_or_create_preferences(db, current_user)
    db.commit()
    active_devices = (
        db.query(NotificationDeviceToken)
        .filter(
            NotificationDeviceToken.user_id == current_user.id,
            NotificationDeviceToken.is_active.is_(True),
        )
        .count()
    )
    return NotificationPreferencesOut(
        push_enabled=pref.push_enabled,
        sms_enabled=pref.sms_enabled,
        whatsapp_enabled=pref.whatsapp_enabled,
        sms_number=pref.sms_number,
        whatsapp_number=pref.whatsapp_number,
        account_phone_number=current_user.phone_number,
        active_android_devices=active_devices,
        channels=ChannelConfigStatus(**channel_configuration_status()),
    )


@router.put("/preferences", response_model=NotificationPreferencesOut)
def update_notification_preferences(
    data: NotificationPreferencesUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    pref = get_or_create_preferences(db, current_user)
    if data.push_enabled is not None:
        pref.push_enabled = data.push_enabled
    if data.sms_enabled is not None:
        pref.sms_enabled = data.sms_enabled
    if data.whatsapp_enabled is not None:
        pref.whatsapp_enabled = data.whatsapp_enabled
    if "sms_number" in data.model_fields_set:
        pref.sms_number = data.sms_number
    if "whatsapp_number" in data.model_fields_set:
        pref.whatsapp_number = data.whatsapp_number

    # Also keep account phone synced if user had none set yet
    preferred_phone = pref.whatsapp_number or pref.sms_number
    if preferred_phone and not current_user.phone_number:
        duplicate = (
            db.query(User.id)
            .filter(User.phone_number == preferred_phone, User.id != current_user.id)
            .first()
        )
        if not duplicate:
            current_user.phone_number = preferred_phone

    db.commit()
    db.refresh(pref)
    active_devices = (
        db.query(NotificationDeviceToken)
        .filter(
            NotificationDeviceToken.user_id == current_user.id,
            NotificationDeviceToken.is_active.is_(True),
        )
        .count()
    )
    return NotificationPreferencesOut(
        push_enabled=pref.push_enabled,
        sms_enabled=pref.sms_enabled,
        whatsapp_enabled=pref.whatsapp_enabled,
        sms_number=pref.sms_number,
        whatsapp_number=pref.whatsapp_number,
        account_phone_number=current_user.phone_number,
        active_android_devices=active_devices,
        channels=ChannelConfigStatus(**channel_configuration_status()),
    )


@router.post("/devices", response_model=DeviceTokenOut, status_code=status.HTTP_201_CREATED)
def register_device_token(
    data: DeviceTokenRegister,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    existing = (
        db.query(NotificationDeviceToken)
        .filter(NotificationDeviceToken.device_token == data.device_token)
        .first()
    )
    if existing is not None:
        existing.user_id = current_user.id
        existing.platform = data.platform
        existing.device_name = data.device_name
        existing.is_active = True
        existing.last_seen_at = now
        row = existing
    else:
        row = NotificationDeviceToken(
            user_id=current_user.id,
            platform=data.platform,
            device_token=data.device_token,
            device_name=data.device_name,
            is_active=True,
            last_seen_at=now,
        )
        db.add(row)
    db.commit()
    db.refresh(row)
    return DeviceTokenOut.model_validate(row)


@router.delete("/devices/{device_token}")
def deactivate_device_token(
    device_token: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = (
        db.query(NotificationDeviceToken)
        .filter(
            NotificationDeviceToken.device_token == device_token,
            NotificationDeviceToken.user_id == current_user.id,
        )
        .first()
    )
    if row is not None:
        row.is_active = False
        db.commit()
    return {"message": "Device token deactivated"}
