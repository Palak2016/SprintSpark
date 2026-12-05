"""Configurable multi-channel notification dispatcher (In-App, FCM, Twilio SMS, WhatsApp)."""

from __future__ import annotations

import json
import logging
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional

import httpx
import jwt
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.company_notifications import (
    CompanyAdditionRequest,
    NotificationDeliveryLog,
    NotificationDeviceToken,
    UserNotificationPreference,
)
from app.models.notification import Notification
from app.models.user import User
from app.services.realtime import realtime_manager

logger = logging.getLogger(__name__)


def mask_phone(phone: Optional[str]) -> Optional[str]:
    if not phone:
        return None
    cleaned = phone.strip()
    if len(cleaned) <= 4:
        return "****"
    return f"{cleaned[:3]}****{cleaned[-4:]}"


def mask_token(token: Optional[str]) -> Optional[str]:
    if not token:
        return None
    cleaned = token.strip()
    if len(cleaned) <= 8:
        return "****"
    return f"{cleaned[:6]}...{cleaned[-4:]}"


@dataclass
class ChannelResult:
    channel: str
    provider: str
    status: str
    destination: Optional[str] = None
    provider_message_id: Optional[str] = None
    error_message: Optional[str] = None
    payload_preview: Optional[str] = None


def channel_configuration_status() -> dict[str, Any]:
    fcm_ready = bool(
        settings.FCM_ENABLED
        and settings.FCM_SERVICE_ACCOUNT_JSON
    )
    sms_ready = bool(
        settings.TWILIO_ENABLED
        and settings.TWILIO_ACCOUNT_SID
        and settings.TWILIO_AUTH_TOKEN
        and settings.TWILIO_FROM_NUMBER
    )
    whatsapp_provider = (settings.WHATSAPP_PROVIDER or "meta").strip().lower()
    if whatsapp_provider == "twilio":
        whatsapp_ready = bool(
            settings.WHATSAPP_ENABLED
            and settings.TWILIO_ACCOUNT_SID
            and settings.TWILIO_AUTH_TOKEN
            and settings.TWILIO_WHATSAPP_FROM
        )
    else:
        whatsapp_ready = bool(
            settings.WHATSAPP_ENABLED
            and settings.WHATSAPP_PHONE_NUMBER_ID
            and settings.WHATSAPP_ACCESS_TOKEN
        )
    return {
        "fcm_configured": fcm_ready,
        "sms_configured": sms_ready,
        "whatsapp_configured": whatsapp_ready,
        "whatsapp_provider": whatsapp_provider,
    }


def get_or_create_preferences(db: Session, user: User) -> UserNotificationPreference:
    pref = (
        db.query(UserNotificationPreference)
        .filter(UserNotificationPreference.user_id == user.id)
        .first()
    )
    if pref is None:
        pref = UserNotificationPreference(
            user_id=user.id,
            push_enabled=True,
            sms_enabled=True,
            whatsapp_enabled=True,
        )
        db.add(pref)
        db.flush()
    return pref


def _load_fcm_service_account() -> Optional[dict[str, Any]]:
    raw = settings.FCM_SERVICE_ACCOUNT_JSON
    if not raw:
        return None
    raw_stripped = raw.strip()
    try:
        if raw_stripped.startswith("{"):
            return json.loads(raw_stripped)
        path = Path(raw_stripped)
        if path.is_file():
            return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        logger.warning("Could not parse FCM_SERVICE_ACCOUNT_JSON.", exc_info=True)
    return None


def _get_fcm_access_token(service_account: dict[str, Any]) -> str:
    now = int(time.time())
    token_uri = service_account.get("token_uri") or "https://oauth2.googleapis.com/token"
    assertion = jwt.encode(
        {
            "iss": service_account["client_email"],
            "scope": "https://www.googleapis.com/auth/firebase.messaging",
            "aud": token_uri,
            "iat": now,
            "exp": now + 3600,
        },
        service_account["private_key"],
        algorithm="RS256",
    )
    with httpx.Client(timeout=8.0) as client:
        resp = client.post(
            token_uri,
            data={
                "grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
                "assertion": assertion,
            },
        )
        resp.raise_for_status()
        return resp.json()["access_token"]


def _send_fcm_message(
    device_token: str,
    title: str,
    body: str,
    data: dict[str, str],
) -> ChannelResult:
    service_account = _load_fcm_service_account()
    project_id = settings.FCM_PROJECT_ID or (service_account or {}).get("project_id")
    if not settings.FCM_ENABLED or not service_account or not project_id:
        return ChannelResult(
            channel="FCM",
            provider="firebase_fcm",
            status="SKIPPED_UNCONFIGURED",
            destination=mask_token(device_token),
            payload_preview=f"{title}: {body}"[:240],
        )

    try:
        access_token = _get_fcm_access_token(service_account)
        url = f"https://fcm.googleapis.com/v1/projects/{project_id}/messages:send"
        payload = {
            "message": {
                "token": device_token,
                "notification": {"title": title, "body": body},
                "data": data,
                "android": {
                    "priority": "HIGH",
                    "notification": {
                        "channel_id": "workpilot_company_alerts",
                        "click_action": "WORKPILOT_OPEN_LINK",
                    },
                },
            }
        }
        with httpx.Client(timeout=8.0) as client:
            resp = client.post(
                url,
                headers={"Authorization": f"Bearer {access_token}"},
                json=payload,
            )
            resp.raise_for_status()
            msg_id = resp.json().get("name")
        return ChannelResult(
            channel="FCM",
            provider="firebase_fcm",
            status="SENT",
            destination=mask_token(device_token),
            provider_message_id=msg_id,
            payload_preview=f"{title}: {body}"[:240],
        )
    except Exception as exc:
        logger.warning("FCM delivery failed: %s", type(exc).__name__)
        return ChannelResult(
            channel="FCM",
            provider="firebase_fcm",
            status="FAILED",
            destination=mask_token(device_token),
            error_message=str(exc)[:400],
            payload_preview=f"{title}: {body}"[:240],
        )


def _send_twilio_sms(to_number: str, message_body: str) -> ChannelResult:
    if (
        not settings.TWILIO_ENABLED
        or not settings.TWILIO_ACCOUNT_SID
        or not settings.TWILIO_AUTH_TOKEN
        or not settings.TWILIO_FROM_NUMBER
    ):
        return ChannelResult(
            channel="SMS",
            provider="twilio_sms",
            status="SKIPPED_UNCONFIGURED",
            destination=mask_phone(to_number),
            payload_preview=message_body[:300],
        )

    url = f"https://api.twilio.com/2010-04-01/Accounts/{settings.TWILIO_ACCOUNT_SID}/Messages.json"
    try:
        with httpx.Client(timeout=8.0) as client:
            resp = client.post(
                url,
                auth=(settings.TWILIO_ACCOUNT_SID, settings.TWILIO_AUTH_TOKEN),
                data={
                    "From": settings.TWILIO_FROM_NUMBER,
                    "To": to_number,
                    "Body": message_body,
                },
            )
            resp.raise_for_status()
            sid = resp.json().get("sid")
        return ChannelResult(
            channel="SMS",
            provider="twilio_sms",
            status="SENT",
            destination=mask_phone(to_number),
            provider_message_id=sid,
            payload_preview=message_body[:300],
        )
    except Exception as exc:
        logger.warning("Twilio SMS delivery failed: %s", type(exc).__name__)
        return ChannelResult(
            channel="SMS",
            provider="twilio_sms",
            status="FAILED",
            destination=mask_phone(to_number),
            error_message=str(exc)[:400],
            payload_preview=message_body[:300],
        )


def _send_whatsapp_message(to_number: str, message_body: str, template_vars: Optional[list[str]] = None) -> ChannelResult:
    provider_mode = (settings.WHATSAPP_PROVIDER or "meta").strip().lower()
    if provider_mode == "twilio":
        if (
            not settings.WHATSAPP_ENABLED
            or not settings.TWILIO_ACCOUNT_SID
            or not settings.TWILIO_AUTH_TOKEN
            or not settings.TWILIO_WHATSAPP_FROM
        ):
            return ChannelResult(
                channel="WHATSAPP",
                provider="twilio_whatsapp",
                status="SKIPPED_UNCONFIGURED",
                destination=mask_phone(to_number),
                payload_preview=message_body[:300],
            )
        url = f"https://api.twilio.com/2010-04-01/Accounts/{settings.TWILIO_ACCOUNT_SID}/Messages.json"
        wa_to = to_number if to_number.startswith("whatsapp:") else f"whatsapp:{to_number}"
        wa_from = (
            settings.TWILIO_WHATSAPP_FROM
            if settings.TWILIO_WHATSAPP_FROM.startswith("whatsapp:")
            else f"whatsapp:{settings.TWILIO_WHATSAPP_FROM}"
        )
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.post(
                    url,
                    auth=(settings.TWILIO_ACCOUNT_SID, settings.TWILIO_AUTH_TOKEN),
                    data={"From": wa_from, "To": wa_to, "Body": message_body},
                )
                resp.raise_for_status()
                sid = resp.json().get("sid")
            return ChannelResult(
                channel="WHATSAPP",
                provider="twilio_whatsapp",
                status="SENT",
                destination=mask_phone(to_number),
                provider_message_id=sid,
                payload_preview=message_body[:300],
            )
        except Exception as exc:
            logger.warning("Twilio WhatsApp delivery failed: %s", type(exc).__name__)
            return ChannelResult(
                channel="WHATSAPP",
                provider="twilio_whatsapp",
                status="FAILED",
                destination=mask_phone(to_number),
                error_message=str(exc)[:400],
                payload_preview=message_body[:300],
            )

    # Default: Meta WhatsApp Business Cloud API
    if (
        not settings.WHATSAPP_ENABLED
        or not settings.WHATSAPP_PHONE_NUMBER_ID
        or not settings.WHATSAPP_ACCESS_TOKEN
    ):
        return ChannelResult(
            channel="WHATSAPP",
            provider="meta_whatsapp",
            status="SKIPPED_UNCONFIGURED",
            destination=mask_phone(to_number),
            payload_preview=message_body[:300],
        )

    api_version = settings.WHATSAPP_API_VERSION or "v21.0"
    url = f"https://graph.facebook.com/{api_version}/{settings.WHATSAPP_PHONE_NUMBER_ID}/messages"
    wa_recipient = to_number.lstrip("+")
    if settings.WHATSAPP_TEMPLATE_NAME:
        payload: dict[str, Any] = {
            "messaging_product": "whatsapp",
            "to": wa_recipient,
            "type": "template",
            "template": {
                "name": settings.WHATSAPP_TEMPLATE_NAME,
                "language": {"code": settings.WHATSAPP_TEMPLATE_LANG or "en_US"},
            },
        }
        if template_vars:
            payload["template"]["components"] = [
                {
                    "type": "body",
                    "parameters": [{"type": "text", "text": val} for val in template_vars],
                }
            ]
    else:
        payload = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": wa_recipient,
            "type": "text",
            "text": {"preview_url": True, "body": message_body},
        }

    try:
        with httpx.Client(timeout=8.0) as client:
            resp = client.post(
                url,
                headers={
                    "Authorization": f"Bearer {settings.WHATSAPP_ACCESS_TOKEN}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
            resp.raise_for_status()
            messages = resp.json().get("messages") or []
            msg_id = messages[0].get("id") if messages else None
        return ChannelResult(
            channel="WHATSAPP",
            provider="meta_whatsapp",
            status="SENT",
            destination=mask_phone(to_number),
            provider_message_id=msg_id,
            payload_preview=message_body[:300],
        )
    except Exception as exc:
        logger.warning("Meta WhatsApp delivery failed: %s", type(exc).__name__)
        return ChannelResult(
            channel="WHATSAPP",
            provider="meta_whatsapp",
            status="FAILED",
            destination=mask_phone(to_number),
            error_message=str(exc)[:400],
            payload_preview=message_body[:300],
        )


def build_company_request_links(request_id: int) -> tuple[str, str]:
    relative_path = f"/manager/company-requests?requestId={request_id}"
    web_url = f"{settings.FRONTEND_BASE_URL.rstrip('/')}{relative_path}"
    raw_scheme = (settings.ANDROID_APP_DEEP_LINK_SCHEME or "workpilot://").strip()
    scheme = raw_scheme if raw_scheme.endswith("://") else f"{raw_scheme.rstrip(':/')}://"
    android_deep_link = f"{scheme}manager/company-requests?requestId={request_id}"
    return web_url, android_deep_link


def dispatch_company_addition_request_notifications(
    db: Session,
    company_request: CompanyAdditionRequest,
    requester: User,
    manager: User,
) -> list[NotificationDeliveryLog]:
    """Send In-App, Real-Time, Android FCM, WhatsApp, and SMS notifications to the assigned manager."""
    web_url, android_deep_link = build_company_request_links(company_request.id)
    relative_link = f"/manager/company-requests?requestId={company_request.id}"

    requester_contact = requester.email + (f" ({requester.phone_number})" if requester.phone_number else "")
    title = f"New Company Request: {company_request.company_name}"
    in_app_message = (
        f"{requester.full_name} ({requester_contact}) submitted a request to add "
        f"'{company_request.company_name}'"
        + (f" [{company_request.industry}]" if company_request.industry else "")
        + f". Details: {company_request.justification[:220]}"
    )

    notification = Notification(
        user_id=manager.id,
        type="COMPANY_ADDITION_REQUEST",
        title=title,
        message=in_app_message,
        link=relative_link,
    )
    db.add(notification)
    db.flush()

    logs: list[NotificationDeliveryLog] = [
        NotificationDeliveryLog(
            notification_id=notification.id,
            company_request_id=company_request.id,
            recipient_user_id=manager.id,
            channel="IN_APP",
            destination=f"user:{manager.id}",
            status="SENT",
            provider="internal",
            payload_preview=in_app_message[:300],
        )
    ]

    pref = get_or_create_preferences(db, manager)
    sms_target = pref.sms_number or manager.phone_number
    whatsapp_target = pref.whatsapp_number or manager.phone_number

    rich_message = (
        f"WorkPilot AI Alert — Request #{company_request.id}\n"
        f"Employee: {requester.full_name} ({requester.email}"
        + (f", {requester.phone_number}" if requester.phone_number else "")
        + ")\n"
        f"Requested Company: {company_request.company_name}"
        + (f" ({company_request.industry})" if company_request.industry else "")
        + "\n"
        + (f"Website: {company_request.company_website}\n" if company_request.company_website else "")
        + f"Details: {company_request.justification[:200]}\n"
        f"Review & Approve (Web): {web_url}\n"
        f"Open in Android App: {android_deep_link}"
    )

    # 1. Android Push via FCM
    active_tokens = (
        db.query(NotificationDeviceToken)
        .filter(
            NotificationDeviceToken.user_id == manager.id,
            NotificationDeviceToken.is_active.is_(True),
        )
        .all()
    )
    if not pref.push_enabled:
        logs.append(
            NotificationDeliveryLog(
                notification_id=notification.id,
                company_request_id=company_request.id,
                recipient_user_id=manager.id,
                channel="FCM",
                destination=f"{len(active_tokens)} device(s)",
                status="SKIPPED_DISABLED",
                provider="firebase_fcm",
                payload_preview=title,
            )
        )
    elif not active_tokens:
        logs.append(
            NotificationDeliveryLog(
                notification_id=notification.id,
                company_request_id=company_request.id,
                recipient_user_id=manager.id,
                channel="FCM",
                destination=None,
                status="SKIPPED_NO_TARGET",
                provider="firebase_fcm",
                payload_preview=title,
            )
        )
    else:
        for token_row in active_tokens:
            res = _send_fcm_message(
                device_token=token_row.device_token,
                title=title,
                body=f"{requester.full_name} requested to add {company_request.company_name}. Tap to review.",
                data={
                    "type": "COMPANY_ADDITION_REQUEST",
                    "request_id": str(company_request.id),
                    "company_name": company_request.company_name,
                    "employee_name": requester.full_name,
                    "employee_email": requester.email,
                    "action_url": relative_link,
                    "web_url": web_url,
                    "deep_link": android_deep_link,
                },
            )
            logs.append(
                NotificationDeliveryLog(
                    notification_id=notification.id,
                    company_request_id=company_request.id,
                    recipient_user_id=manager.id,
                    channel=res.channel,
                    destination=res.destination,
                    status=res.status,
                    provider=res.provider,
                    provider_message_id=res.provider_message_id,
                    error_message=res.error_message,
                    payload_preview=res.payload_preview,
                )
            )

    # 2. WhatsApp
    if not pref.whatsapp_enabled:
        logs.append(
            NotificationDeliveryLog(
                notification_id=notification.id,
                company_request_id=company_request.id,
                recipient_user_id=manager.id,
                channel="WHATSAPP",
                destination=mask_phone(whatsapp_target),
                status="SKIPPED_DISABLED",
                provider="meta_whatsapp",
                payload_preview=rich_message[:300],
            )
        )
    elif not whatsapp_target:
        logs.append(
            NotificationDeliveryLog(
                notification_id=notification.id,
                company_request_id=company_request.id,
                recipient_user_id=manager.id,
                channel="WHATSAPP",
                destination=None,
                status="SKIPPED_NO_TARGET",
                provider="meta_whatsapp",
                payload_preview=rich_message[:300],
            )
        )
    else:
        wa_res = _send_whatsapp_message(
            whatsapp_target,
            rich_message,
            template_vars=[
                requester.full_name,
                company_request.company_name,
                web_url,
            ],
        )
        logs.append(
            NotificationDeliveryLog(
                notification_id=notification.id,
                company_request_id=company_request.id,
                recipient_user_id=manager.id,
                channel=wa_res.channel,
                destination=wa_res.destination,
                status=wa_res.status,
                provider=wa_res.provider,
                provider_message_id=wa_res.provider_message_id,
                error_message=wa_res.error_message,
                payload_preview=wa_res.payload_preview,
            )
        )

    # 3. Twilio SMS
    sms_text = (
        f"WorkPilot AI: {requester.full_name} ({requester.email}) requested to add company "
        f"'{company_request.company_name}'. Review: {web_url}"
    )
    if not pref.sms_enabled:
        logs.append(
            NotificationDeliveryLog(
                notification_id=notification.id,
                company_request_id=company_request.id,
                recipient_user_id=manager.id,
                channel="SMS",
                destination=mask_phone(sms_target),
                status="SKIPPED_DISABLED",
                provider="twilio_sms",
                payload_preview=sms_text[:300],
            )
        )
    elif not sms_target:
        logs.append(
            NotificationDeliveryLog(
                notification_id=notification.id,
                company_request_id=company_request.id,
                recipient_user_id=manager.id,
                channel="SMS",
                destination=None,
                status="SKIPPED_NO_TARGET",
                provider="twilio_sms",
                payload_preview=sms_text[:300],
            )
        )
    else:
        sms_res = _send_twilio_sms(sms_target, sms_text)
        logs.append(
            NotificationDeliveryLog(
                notification_id=notification.id,
                company_request_id=company_request.id,
                recipient_user_id=manager.id,
                channel=sms_res.channel,
                destination=sms_res.destination,
                status=sms_res.status,
                provider=sms_res.provider,
                provider_message_id=sms_res.provider_message_id,
                error_message=sms_res.error_message,
                payload_preview=sms_res.payload_preview,
            )
        )

    for entry in logs:
        db.add(entry)
    db.flush()

    realtime_manager.publish_to_user(
        manager.id,
        "NOTIFICATION_CREATED",
        {
            "notification_id": notification.id,
            "type": notification.type,
            "company_request_id": company_request.id,
            "link": relative_link,
        },
    )
    return logs


def push_fcm_best_effort(db: Session, user_id: int, title: str, body: str, link: str) -> None:
    """Optional best-effort Android push for standard in-app notifications."""
    pref = (
        db.query(UserNotificationPreference)
        .filter(UserNotificationPreference.user_id == user_id)
        .first()
    )
    if pref is not None and not pref.push_enabled:
        return
    tokens = (
        db.query(NotificationDeviceToken)
        .filter(
            NotificationDeviceToken.user_id == user_id,
            NotificationDeviceToken.is_active.is_(True),
        )
        .all()
    )
    for token_row in tokens:
        _send_fcm_message(
            token_row.device_token,
            title,
            body,
            {"action_url": link, "type": "GENERAL"},
        )
