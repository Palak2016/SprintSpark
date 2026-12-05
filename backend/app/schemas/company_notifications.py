from typing import List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.auth import PHONE_PATTERN, UserSimple, normalize_phone
from app.schemas.timestamps import UTCDateTime


class CompanyRequestManagerOption(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: str
    designation: Optional[str] = None
    has_phone: bool = False
    has_android_push: bool = False


class CompanyAdditionRequestCreate(BaseModel):
    company_name: str = Field(..., min_length=2, max_length=255)
    industry: Optional[str] = Field(default=None, max_length=120)
    company_website: Optional[str] = Field(default=None, max_length=500)
    justification: str = Field(..., min_length=5, max_length=2000)
    requester_notes: Optional[str] = Field(default=None, max_length=1000)
    assigned_manager_id: int = Field(..., gt=0)

    @field_validator("company_name", "industry", "company_website", "justification", "requester_notes", mode="before")
    @classmethod
    def strip_strings(cls, value):
        if isinstance(value, str):
            cleaned = value.strip()
            return cleaned or None
        return value


class CompanyAdditionRequestDecision(BaseModel):
    decision: Literal["APPROVE", "REJECT"]
    review_notes: Optional[str] = Field(default=None, max_length=1000)

    @field_validator("review_notes", mode="before")
    @classmethod
    def strip_notes(cls, value):
        if isinstance(value, str):
            cleaned = value.strip()
            return cleaned or None
        return value


class NotificationDeliveryLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    channel: str
    destination: Optional[str] = None
    status: str
    provider: str
    provider_message_id: Optional[str] = None
    error_message: Optional[str] = None
    payload_preview: Optional[str] = None
    created_at: UTCDateTime


class CompanyAdditionRequestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    requester_id: int
    assigned_manager_id: int
    company_name: str
    industry: Optional[str] = None
    company_website: Optional[str] = None
    justification: str
    requester_notes: Optional[str] = None
    status: str
    reviewed_by: Optional[int] = None
    reviewed_at: Optional[UTCDateTime] = None
    review_notes: Optional[str] = None
    created_company_id: Optional[int] = None
    created_company_join_code: Optional[str] = None
    action_web_url: str
    action_android_link: str
    created_at: UTCDateTime
    updated_at: UTCDateTime
    requester: Optional[UserSimple] = None
    requester_phone: Optional[str] = None
    assigned_manager: Optional[UserSimple] = None
    deliveries: List[NotificationDeliveryLogOut] = Field(default_factory=list)


class DeviceTokenRegister(BaseModel):
    device_token: str = Field(..., min_length=12, max_length=512)
    platform: Literal["android", "web"] = "android"
    device_name: Optional[str] = Field(default=None, max_length=120)


class DeviceTokenOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    platform: str
    device_name: Optional[str] = None
    is_active: bool
    last_seen_at: UTCDateTime


class ChannelConfigStatus(BaseModel):
    fcm_configured: bool
    sms_configured: bool
    whatsapp_configured: bool
    whatsapp_provider: str


class NotificationPreferencesOut(BaseModel):
    push_enabled: bool
    sms_enabled: bool
    whatsapp_enabled: bool
    sms_number: Optional[str] = None
    whatsapp_number: Optional[str] = None
    account_phone_number: Optional[str] = None
    active_android_devices: int = 0
    channels: ChannelConfigStatus


class NotificationPreferencesUpdate(BaseModel):
    push_enabled: Optional[bool] = None
    sms_enabled: Optional[bool] = None
    whatsapp_enabled: Optional[bool] = None
    sms_number: Optional[str] = None
    whatsapp_number: Optional[str] = None

    @field_validator("sms_number", "whatsapp_number", mode="before")
    @classmethod
    def validate_phone(cls, value):
        normalized = normalize_phone(value)
        if normalized is not None and not PHONE_PATTERN.fullmatch(str(normalized)):
            raise ValueError(
                "Enter a valid phone number with country code, for example +91 98765 43210."
            )
        return normalized
