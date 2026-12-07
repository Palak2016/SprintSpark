from datetime import date, timedelta
from types import SimpleNamespace

from app.models.assistant import AssistantDocument
from app.models.company_access import CompanyAdmin
from app.models.project import Project
from app.models.task import Task
from app.models.user import ManagerApprovalStatus, User, UserRole


def _headers(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def test_upload_requires_manager_or_company_admin(client, employee_token):
    response = client.post(
        "/api/v1/assistant/documents",
        headers=_headers(employee_token),
        files={"file": ("brief.txt", b"Build a React portal", "text/plain")},
    )
    assert response.status_code == 403


def test_manager_upload_and_self_service_skills(client, db_session, manager_token):
    upload = client.post(
        "/api/v1/assistant/documents",
        headers=_headers(manager_token),
        files={"file": ("brief.txt", b"Build a Python service", "text/plain")},
    )
    assert upload.status_code == 201, upload.text
    assert upload.json()["character_count"] == len("Build a Python service")

    skills = client.patch(
        "/api/v1/auth/me/skills",
        headers=_headers(manager_token),
        json={"skills": ["Python", "PostgreSQL"]},
    )
    assert skills.status_code == 200
    assert skills.json()["skills"] == "Python, PostgreSQL"
    assert db_session.query(User).filter(User.id == 1).one().skills == "Python, PostgreSQL"

    unsupported_skills = client.patch(
        "/api/v1/auth/me/skills",
        headers=_headers(manager_token),
        json={"skills": ["Custom handwritten skill"]},
    )
    assert unsupported_skills.status_code == 422


def test_chat_retrieval_only_includes_accessible_project_documents(
    client,
    db_session,
    manager_token,
    employee_token,
    monkeypatch,
):
    company_id = db_session.query(User).filter(User.id == 1).one().company_id
    own_project = db_session.query(Project).filter(Project.id == 1).one()
    hidden_project = Project(
        name="Private manager project",
        description="Not assigned to the employee",
        manager_id=1,
        company_id=company_id,
        status="PLANNING",
        start_date=date.today(),
        target_end_date=date.today() + timedelta(days=14),
    )
    db_session.add(hidden_project)
    db_session.flush()
    visible = AssistantDocument(
        company_id=company_id,
        project_id=own_project.id,
        uploaded_by=1,
        filename="migration.txt",
        content_text="The project uses Kubernetes for container orchestration.",
    )
    hidden = AssistantDocument(
        company_id=company_id,
        project_id=hidden_project.id,
        uploaded_by=1,
        filename="private.txt",
        content_text="The private project also uses Kubernetes.",
    )
    db_session.add_all([visible, hidden])
    db_session.commit()
    captured = []

    def fake_model(system_prompt, user_prompt):
        captured.append(user_prompt)
        return SimpleNamespace(content={"answer": "The project uses Kubernetes.", "approval_email": None})

    monkeypatch.setattr("app.api.v1.assistant.call_json_model", fake_model)

    response = client.post(
        "/api/v1/assistant/chat",
        headers=_headers(employee_token),
        json={"message": "Which platform uses Kubernetes?", "project_id": own_project.id},
    )
    assert response.status_code == 200
    assert [source["filename"] for source in response.json()["sources"]] == ["migration.txt"]
    assert "Kubernetes for container orchestration" in captured[0]
    assert "private.txt" not in captured[0]

    all_projects_response = client.post(
        "/api/v1/assistant/chat",
        headers=_headers(employee_token),
        json={"message": "Which platform uses Kubernetes?"},
    )
    assert all_projects_response.status_code == 200
    assert all(
        source["filename"] != "private.txt"
        for source in all_projects_response.json()["sources"]
    )


def test_chat_history_is_private_and_scoped_to_the_selected_project(
    client,
    db_session,
    manager_token,
    employee_token,
    monkeypatch,
):
    project = db_session.query(Project).filter(Project.id == 1).one()
    captured = []

    def fake_model(_system_prompt, user_prompt):
        captured.append(user_prompt)
        return SimpleNamespace(content={
            "answer": f"Answer {len(captured)}",
            "approval_email": None,
        })

    monkeypatch.setattr("app.api.v1.assistant.call_json_model", fake_model)
    first = client.post(
        "/api/v1/assistant/chat",
        headers=_headers(manager_token),
        json={"message": "What is the project goal?", "project_id": project.id},
    )
    assert first.status_code == 200, first.text
    conversation_id = first.json()["conversation_id"]

    follow_up = client.post(
        "/api/v1/assistant/chat",
        headers=_headers(manager_token),
        json={
            "message": "What did you just answer?",
            "project_id": project.id,
            "conversation_id": conversation_id,
        },
    )
    assert follow_up.status_code == 200, follow_up.text
    assert "What is the project goal?" in captured[1]
    assert "Answer 1" in captured[1]

    history = client.get(
        f"/api/v1/assistant/conversations/{conversation_id}",
        headers=_headers(manager_token),
    )
    assert history.status_code == 200
    assert history.json()["title"] == "What is the project goal?"
    assert history.json()["updated_at"].endswith("+00:00")
    assert [message["role"] for message in history.json()["messages"]] == [
        "user", "assistant", "user", "assistant",
    ]

    general_chat = client.post(
        "/api/v1/assistant/chat",
        headers=_headers(manager_token),
        json={"message": "Start a general conversation"},
    )
    assert general_chat.status_code == 200, general_chat.text
    general_conversation_id = general_chat.json()["conversation_id"]

    project_history = client.get(
        f"/api/v1/assistant/conversations?project_id={project.id}",
        headers=_headers(manager_token),
    )
    assert [item["id"] for item in project_history.json()] == [conversation_id]
    general_history = client.get(
        "/api/v1/assistant/conversations",
        headers=_headers(manager_token),
    )
    assert {item["id"] for item in general_history.json()} == {
        conversation_id,
        general_conversation_id,
    }
    assert general_history.json()[0]["id"] == general_conversation_id

    private_history = client.get(
        f"/api/v1/assistant/conversations/{conversation_id}",
        headers=_headers(employee_token),
    )
    assert private_history.status_code == 404
    employee_history = client.get(
        "/api/v1/assistant/conversations",
        headers=_headers(employee_token),
    )
    employee_conversation_ids = {item["id"] for item in employee_history.json()}
    assert conversation_id not in employee_conversation_ids
    assert general_conversation_id not in employee_conversation_ids

    mismatched_scope = client.post(
        "/api/v1/assistant/chat",
        headers=_headers(manager_token),
        json={"message": "Switch projects", "conversation_id": conversation_id},
    )
    assert mismatched_scope.status_code == 409


def test_manager_can_generate_and_confirm_document_project_plan(
    client,
    db_session,
    manager_token,
    monkeypatch,
):
    manager = db_session.query(User).filter(User.id == 1).one()
    company_id = manager.company_id
    manager.skills = "Python"
    mismatched_member = db_session.query(User).filter(User.id == 2).one()
    mismatched_member.skills = "React"
    matched_member = User(
        email="python.specialist@example.com",
        hashed_password="not-used",
        full_name="Python Specialist",
        role="EMPLOYEE",
        company_id=company_id,
        company_name="WorkPilot AI",
        skills="Python",
        approval_status=ManagerApprovalStatus.APPROVED.value,
    )
    second_matched_member = User(
        email="python.specialist2@example.com",
        hashed_password="not-used",
        full_name="Second Python Specialist",
        role=UserRole.EMPLOYEE.value,
        company_id=company_id,
        company_name="WorkPilot AI",
        skills="Python",
        approval_status=ManagerApprovalStatus.APPROVED.value,
    )
    admin = User(
        email="company.admin@example.com",
        hashed_password="not-used",
        full_name="Company Admin",
        role=UserRole.ADMIN.value,
        company_id=company_id,
        company_name="WorkPilot AI",
        skills="Python",
        approval_status=ManagerApprovalStatus.APPROVED.value,
    )
    db_session.add_all([matched_member, second_matched_member, admin])
    db_session.flush()
    document = AssistantDocument(
        company_id=company_id,
        project_id=None,
        uploaded_by=manager.id,
        filename="project.md",
        content_text="Build an internal API using Python and PostgreSQL.",
    )
    db_session.add(document)
    db_session.commit()
    today = date.today()
    plan = {
        "name": "Internal API",
        "description": "A secure internal service.",
        "start_date": today.isoformat(),
        "target_end_date": (today + timedelta(days=10)).isoformat(),
        "members": [{"user_id": 2, "role_in_project": "Backend Developer"}],
        "tasks": [{
            "title": "Build API endpoints",
            "description": "Implement the documented service endpoints.",
            "priority": "HIGH",
            "estimated_hours": 12,
            "start_date": today.isoformat(),
            "due_date": (today + timedelta(days=5)).isoformat(),
            "skills_required": ["Python"],
            "assignee_id": manager.id,
        }, {
            "title": "Add API tests",
            "description": "Test the documented service endpoints.",
            "priority": "HIGH",
            "estimated_hours": 6,
            "start_date": today.isoformat(),
            "due_date": (today + timedelta(days=7)).isoformat(),
            "skills_required": ["Python"],
            "assignee_id": manager.id,
        }],
    }

    def fake_model(system_prompt, user_prompt):
        assert "React" in user_prompt
        return SimpleNamespace(content=plan)

    monkeypatch.setattr("app.api.v1.assistant.call_json_model", fake_model)
    draft_response = client.post(
        "/api/v1/assistant/project-drafts",
        headers=_headers(manager_token),
        json=[document.id],
    )
    assert draft_response.status_code == 201, draft_response.text
    draft = draft_response.json()
    assert draft["plan"]["name"] == "Internal API"
    assert draft["plan"]["tasks"][0]["assignee_id"] == matched_member.id
    assert draft["plan"]["tasks"][1]["assignee_id"] == second_matched_member.id
    assert all(
        task["assignee_id"] not in {manager.id, admin.id}
        for task in draft["plan"]["tasks"]
    )
    assert {member["user_id"] for member in draft["plan"]["members"]} == {
        manager.id,
        matched_member.id,
        second_matched_member.id,
    }

    created_response = client.post(
        "/api/v1/assistant/project-drafts/confirm",
        headers=_headers(manager_token),
        json={"draft_id": draft["draft_id"]},
    )
    assert created_response.status_code == 200, created_response.text
    created = created_response.json()
    assert created["task_count"] == 2
    project = db_session.query(Project).filter(Project.id == created["project_id"]).one()
    assert project.name == "Internal API"
    assert document.project_id == project.id
    assigned_ids = {
        task.assignee_id
        for task in db_session.query(Task).filter(Task.project_id == project.id).all()
    }
    assert assigned_ids == {matched_member.id, second_matched_member.id}
    assert manager.id not in assigned_ids
    assert admin.id not in assigned_ids

    repeated = client.post(
        "/api/v1/assistant/project-drafts/confirm",
        headers=_headers(manager_token),
        json={"draft_id": draft["draft_id"]},
    )
    assert repeated.status_code == 409


def test_manager_retries_project_plan_after_schema_validation_failure(
    client,
    db_session,
    manager_token,
    monkeypatch,
):
    manager = db_session.query(User).filter(User.id == 1).one()
    document = AssistantDocument(
        company_id=manager.company_id,
        project_id=None,
        uploaded_by=manager.id,
        filename="project.md",
        content_text="Build a project using Python.",
    )
    db_session.add(document)
    db_session.commit()
    today = date.today()
    valid_plan = {
        "name": "Python Service",
        "description": "A small internal Python service.",
        "start_date": today.isoformat(),
        "target_end_date": (today + timedelta(days=10)).isoformat(),
        "members": [{"user_id": 2, "role_in_project": "Backend Developer"}],
        "tasks": [{
            "title": "Build service endpoint",
            "description": "Implement the first endpoint.",
            "priority": "HIGH",
            "estimated_hours": 8,
            "start_date": today.isoformat(),
            "due_date": (today + timedelta(days=5)).isoformat(),
            "skills_required": ["Python"],
            "assignee_id": 2,
        }],
    }
    invalid_plan = {key: value for key, value in valid_plan.items() if key != "start_date"}
    prompts = []

    def fake_model(_system_prompt, user_prompt):
        prompts.append(user_prompt)
        if len(prompts) == 1:
            return SimpleNamespace(content=invalid_plan)
        assert "start_date" in user_prompt
        return SimpleNamespace(content=valid_plan)

    monkeypatch.setattr("app.api.v1.assistant.call_json_model", fake_model)
    response = client.post(
        "/api/v1/assistant/project-drafts",
        headers=_headers(manager_token),
        json=[document.id],
    )

    assert response.status_code == 201, response.text
    assert len(prompts) == 2
    assert response.json()["plan"]["name"] == "Python Service"


def test_company_admin_chat_proposes_but_does_not_apply_member_approval(
    client,
    db_session,
    manager_token,
    monkeypatch,
):
    manager = db_session.query(User).filter(User.id == 1).one()
    member = db_session.query(User).filter(User.id == 2).one()
    member.approval_status = ManagerApprovalStatus.PENDING.value
    db_session.add(CompanyAdmin(
        company_id=manager.company_id,
        user_id=manager.id,
        status="ACTIVE",
        grant_reason="ASSIGNMENT_SCRIPT",
    ))
    db_session.commit()

    monkeypatch.setattr(
        "app.api.v1.assistant.call_json_model",
        lambda *_args: SimpleNamespace(content={
            "answer": "I found the pending membership request.",
            "approval_email": member.email,
        }),
    )
    response = client.post(
        "/api/v1/assistant/chat",
        headers=_headers(manager_token),
        json={"message": f"Approve the request for {member.email}"},
    )
    assert response.status_code == 200
    assert response.json()["approval_action"]["user_id"] == member.id
    assert member.approval_status == ManagerApprovalStatus.PENDING.value

    approved = client.post(
        f"/api/v1/companies/{manager.company_id}/members/{member.id}/approve",
        headers=_headers(manager_token),
        json={},
    )
    assert approved.status_code == 200
    assert approved.json()["approval_status"] == ManagerApprovalStatus.APPROVED.value
