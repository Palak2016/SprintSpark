from types import SimpleNamespace


def _auth(token):
    return {"Authorization": f"Bearer {token}"}


def test_company_addition_request_notifies_manager_via_whatsapp_sms_and_fcm(
    client,
    db_session,
    employee_token,
    manager_token,
    monkeypatch,
):
    from app.core.config import settings
    from app.core.security import create_access_token, get_password_hash
    from app.models.user import ManagerApprovalStatus, User, UserRole
    from app.services import notification_dispatcher

    # Create a dedicated employee "Palak" in the same company as the seeded manager
    manager = db_session.query(User).filter(User.email == "manager@workpilot.ai").one()
    manager.phone_number = "+919876500001"
    palak = User(
        email="palak.sharma@workpilot.ai",
        full_name="Palak Sharma",
        phone_number="+919876543211",
        hashed_password=get_password_hash("Password123!"),
        role=UserRole.EMPLOYEE.value,
        company_id=manager.company_id,
        company_name=manager.company_name,
        approval_status=ManagerApprovalStatus.APPROVED.value,
        skills="React, TypeScript",
    )
    db_session.add(palak)
    db_session.commit()
    db_session.refresh(palak)
    palak_token = create_access_token(subject=palak.id, role=palak.role)

    # Manager registers Android FCM device token & confirms notification prefs
    reg = client.post(
        "/api/v1/notifications/devices",
        headers=_auth(manager_token),
        json={
            "device_token": "fcm_android_token_sample_123456",
            "platform": "android",
            "device_name": "Pixel 8",
        },
    )
    assert reg.status_code == 201

    prefs = client.put(
        "/api/v1/notifications/preferences",
        headers=_auth(manager_token),
        json={
            "push_enabled": True,
            "sms_enabled": True,
            "whatsapp_enabled": True,
            "sms_number": "+91 98765 00001",
            "whatsapp_number": "+91 98765 00001",
        },
    )
    assert prefs.status_code == 200
    assert prefs.json()["active_android_devices"] == 1

    # Configure mock FCM, Twilio SMS, and WhatsApp Cloud API settings
    monkeypatch.setattr(settings, "FRONTEND_BASE_URL", "https://app.workpilot.test")
    monkeypatch.setattr(settings, "ANDROID_APP_DEEP_LINK_SCHEME", "workpilot://")
    monkeypatch.setattr(settings, "FCM_ENABLED", True)
    monkeypatch.setattr(settings, "FCM_PROJECT_ID", "workpilot-test")
    monkeypatch.setattr(
        settings,
        "FCM_SERVICE_ACCOUNT_JSON",
        '{"project_id":"workpilot-test","client_email":"fcm@test.iam.gserviceaccount.com","private_key":"unused"}',
    )
    monkeypatch.setattr(settings, "TWILIO_ENABLED", True)
    monkeypatch.setattr(settings, "TWILIO_ACCOUNT_SID", "AC_TEST_SID")
    monkeypatch.setattr(settings, "TWILIO_AUTH_TOKEN", "test_auth_token")
    monkeypatch.setattr(settings, "TWILIO_FROM_NUMBER", "+15005550006")
    monkeypatch.setattr(settings, "WHATSAPP_ENABLED", True)
    monkeypatch.setattr(settings, "WHATSAPP_PROVIDER", "meta")
    monkeypatch.setattr(settings, "WHATSAPP_PHONE_NUMBER_ID", "1234567890")
    monkeypatch.setattr(settings, "WHATSAPP_ACCESS_TOKEN", "meta_wa_test_token")
    monkeypatch.setattr(settings, "WHATSAPP_TEMPLATE_NAME", None)

    monkeypatch.setattr(
        notification_dispatcher,
        "_get_fcm_access_token",
        lambda _sa: "fake-oauth-access-token",
    )

    http_calls = []

    class FakeHttpClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, **kwargs):
            http_calls.append((url, kwargs))
            if "fcm.googleapis.com" in url:
                return SimpleNamespace(
                    raise_for_status=lambda: None,
                    json=lambda: {"name": "projects/workpilot-test/messages/fcm-msg-1"},
                )
            if "api.twilio.com" in url:
                return SimpleNamespace(
                    raise_for_status=lambda: None,
                    json=lambda: {"sid": "SM_TWILIO_123"},
                )
            if "graph.facebook.com" in url:
                return SimpleNamespace(
                    raise_for_status=lambda: None,
                    json=lambda: {"messages": [{"id": "wamid.META123"}]},
                )
            raise AssertionError(f"Unexpected URL: {url}")

    monkeypatch.setattr(notification_dispatcher.httpx, "Client", FakeHttpClient)

    # Employee Palak lists managers and submits a request to add a new company
    managers_resp = client.get("/api/v1/company-requests/managers", headers=_auth(palak_token))
    assert managers_resp.status_code == 200
    assert any(m["id"] == manager.id for m in managers_resp.json())

    create_resp = client.post(
        "/api/v1/company-requests",
        headers=_auth(palak_token),
        json={
            "company_name": "NovaGrid Robotics",
            "industry": "Industrial Automation",
            "company_website": "https://novagrid.example.com",
            "justification": "Onboarding client subsidiary for Q1 robotics rollout.",
            "assigned_manager_id": manager.id,
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["company_name"] == "NovaGrid Robotics"
    assert created["status"] == "PENDING"
    assert created["requester"]["full_name"] == "Palak Sharma"
    assert created["requester_phone"] == "+919876543211"
    assert created["action_web_url"] == f"https://app.workpilot.test/manager/company-requests?requestId={created['id']}"
    assert created["action_android_link"] == f"workpilot://manager/company-requests?requestId={created['id']}"

    deliveries = {d["channel"]: d for d in created["deliveries"]}
    assert deliveries["IN_APP"]["status"] == "SENT"
    assert deliveries["FCM"]["status"] == "SENT"
    assert deliveries["FCM"]["provider_message_id"] == "projects/workpilot-test/messages/fcm-msg-1"
    assert deliveries["WHATSAPP"]["status"] == "SENT"
    assert deliveries["WHATSAPP"]["provider_message_id"] == "wamid.META123"
    assert deliveries["SMS"]["status"] == "SENT"
    assert deliveries["SMS"]["provider_message_id"] == "SM_TWILIO_123"

    # Verify external payloads include employee details, request details, and actionable links
    fcm_call = next(c for c in http_calls if "fcm.googleapis.com" in c[0])
    fcm_data = fcm_call[1]["json"]["message"]["data"]
    assert fcm_data["employee_name"] == "Palak Sharma"
    assert fcm_data["company_name"] == "NovaGrid Robotics"
    assert fcm_data["web_url"] == created["action_web_url"]
    assert fcm_data["deep_link"] == created["action_android_link"]

    wa_call = next(c for c in http_calls if "graph.facebook.com" in c[0])
    wa_body = wa_call[1]["json"]["text"]["body"]
    assert "Palak Sharma" in wa_body
    assert "NovaGrid Robotics" in wa_body
    assert created["action_web_url"] in wa_body
    assert created["action_android_link"] in wa_body

    sms_call = next(c for c in http_calls if "api.twilio.com" in c[0])
    sms_body = sms_call[1]["data"]["Body"]
    assert "Palak Sharma" in sms_body
    assert "NovaGrid Robotics" in sms_body
    assert created["action_web_url"] in sms_body

    # Manager receives in-app notification & approves the request
    notifs = client.get("/api/v1/notifications", headers=_auth(manager_token)).json()
    assert any(
        n["type"] == "COMPANY_ADDITION_REQUEST"
        and "NovaGrid Robotics" in n["title"]
        and "Palak Sharma" in n["message"]
        and f"requestId={created['id']}" in (n["link"] or "")
        for n in notifs
    )

    decision_resp = client.post(
        f"/api/v1/company-requests/{created['id']}/decision",
        headers=_auth(manager_token),
        json={"decision": "APPROVE", "review_notes": "Approved for Q1 rollout."},
    )
    assert decision_resp.status_code == 200
    decided = decision_resp.json()
    assert decided["status"] == "APPROVED"
    assert decided["created_company_id"] is not None
    assert len(decided["created_company_join_code"]) == 8

    # Employee cannot approve their own request
    forbidden_resp = client.post(
        f"/api/v1/company-requests/{created['id']}/decision",
        headers=_auth(palak_token),
        json={"decision": "REJECT"},
    )
    assert forbidden_resp.status_code == 403
