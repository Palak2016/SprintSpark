from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, JSON, String, Text, func
from sqlalchemy.orm import relationship

from app.core.database import Base


class CompanyAdditionRequest(Base):
    """Employee request to add/register a new company, reviewed by an assigned manager."""

    __tablename__ = "company_addition_requests"

    id = Column(Integer, primary_key=True, index=True)
    requester_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    requester_company_id = Column(Integer, ForeignKey("companies.id", ondelete="SET NULL"), nullable=True, index=True)
    assigned_manager_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)

    company_name = Column(String(255), nullable=False)
    industry = Column(String(120), nullable=True)
    company_website = Column(String(500), nullable=True)
    justification = Column(Text, nullable=False)
    requester_notes = Column(Text, nullable=True)

    status = Column(String(32), default="PENDING", nullable=False, index=True)
    reviewed_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reviewed_at = Column(DateTime, nullable=True)
    review_notes = Column(Text, nullable=True)
    created_company_id = Column(Integer, ForeignKey("companies.id", ondelete="SET NULL"), nullable=True)

    created_at = Column(DateTime, default=func.now(), nullable=False)
    updated_at = Column(DateTime, default=func.now(), onupdate=func.now(), nullable=False)

    requester = relationship("User", foreign_keys=[requester_id])
    assigned_manager = relationship("User", foreign_keys=[assigned_manager_id])
    reviewer = relationship("User", foreign_keys=[reviewed_by])
    created_company = relationship("Company", foreign_keys=[created_company_id])
    deliveries = relationship(
        "NotificationDeliveryLog",
        back_populates="company_request",
        cascade="all, delete-orphan",
    )


class NotificationDeviceToken(Base):
    """Android / push device tokens registered by authenticated users."""

    __tablename__ = "notification_device_tokens"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    platform = Column(String(32), default="android", nullable=False)
    device_token = Column(String(512), unique=True, nullable=False, index=True)
    device_name = Column(String(120), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    last_seen_at = Column(DateTime, default=func.now(), nullable=False)
    created_at = Column(DateTime, default=func.now(), nullable=False)

    user = relationship("User")


class UserNotificationPreference(Base):
    """Per-user configurable notification channels (FCM push, SMS, WhatsApp)."""

    __tablename__ = "user_notification_preferences"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    push_enabled = Column(Boolean, default=True, nullable=False)
    sms_enabled = Column(Boolean, default=True, nullable=False)
    whatsapp_enabled = Column(Boolean, default=True, nullable=False)
    sms_number = Column(String(20), nullable=True)
    whatsapp_number = Column(String(20), nullable=True)
    updated_at = Column(DateTime, default=func.now(), onupdate=func.now(), nullable=False)

    user = relationship("User")


class NotificationDeliveryLog(Base):
    """Audit record of multi-channel notification delivery attempts (no secrets stored)."""

    __tablename__ = "notification_delivery_logs"

    id = Column(Integer, primary_key=True, index=True)
    notification_id = Column(Integer, ForeignKey("notifications.id", ondelete="SET NULL"), nullable=True, index=True)
    company_request_id = Column(
        Integer,
        ForeignKey("company_addition_requests.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    recipient_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    channel = Column(String(32), nullable=False)  # IN_APP, FCM, SMS, WHATSAPP
    destination = Column(String(255), nullable=True)
    status = Column(String(32), nullable=False)  # SENT, SKIPPED_UNCONFIGURED, SKIPPED_DISABLED, SKIPPED_NO_TARGET, FAILED
    provider = Column(String(64), nullable=False)
    provider_message_id = Column(String(255), nullable=True)
    error_message = Column(Text, nullable=True)
    payload_preview = Column(Text, nullable=True)
    created_at = Column(DateTime, default=func.now(), nullable=False)

    company_request = relationship("CompanyAdditionRequest", back_populates="deliveries")
    recipient = relationship("User")


class GitHubCommitVerification(Base):
    """Cached read-only factual GitHub commit inspection snapshot for manager review."""

    __tablename__ = "github_commit_verifications"

    id = Column(Integer, primary_key=True, index=True)
    daily_update_id = Column(
        Integer,
        ForeignKey("daily_updates.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    commit_url = Column(String(2048), nullable=False)
    owner = Column(String(255), nullable=False)
    repo = Column(String(255), nullable=False)
    sha = Column(String(64), nullable=False)
    status = Column(String(32), nullable=False)  # VERIFIED, NOT_FOUND, UNAUTHORIZED, RATE_LIMITED, ERROR
    verified = Column(Boolean, default=False, nullable=False)
    details_json = Column(JSON, nullable=False, default=dict)
    checked_at = Column(DateTime, default=func.now(), nullable=False)

    daily_update = relationship("DailyUpdate")
