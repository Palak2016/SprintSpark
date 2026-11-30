from datetime import date, timedelta

from app.models.leave import LeaveRequest, LeaveStatus
from app.models.project import Project
from app.models.task import Task, TaskStatus
from app.models.user import User, UserRole


def test_employee_submit_leave_request(client, employee_token):
    response = client.post("/api/v1/leave-requests", headers={
        "Authorization": f"Bearer {employee_token}"
    }, json={
        "start_date": "2026-11-01",
        "end_date": "2026-11-05",
        "reason": "Personal family leave"
    })
    assert response.status_code == 201
    data = response.json()
    assert data["status"] == "PENDING"
    assert data["reason"] == "Personal family leave"


def test_leave_end_before_start_rejection(client, employee_token):
    response = client.post("/api/v1/leave-requests", headers={
        "Authorization": f"Bearer {employee_token}"
    }, json={
        "start_date": "2026-11-10",
        "end_date": "2026-11-05",
        "reason": "Invalid dates"
    })
    assert response.status_code == 400
    assert "End date cannot be prior" in response.json()["detail"]


def test_team_availability_calculation(client, manager_token, db_session):
    employee = User(
        email="availability.employee@example.com",
        hashed_password="not-used",
        full_name="Availability Employee",
        role=UserRole.EMPLOYEE.value,
        company_id=1,
        company_name="WorkPilot AI",
    )
    db_session.add(employee)
    db_session.flush()
    db_session.add(Task(
        project_id=1,
        title="Availability test task",
        assignee_id=employee.id,
        status=TaskStatus.TODO.value,
        estimated_hours=8,
        start_date=date.today(),
        due_date=date.today() + timedelta(days=1),
    ))
    db_session.flush()

    response = client.get("/api/v1/team-availability", headers={
        "Authorization": f"Bearer {manager_token}"
    })
    assert response.status_code == 200
    avail = response.json()
    assert all(
        member["user"]["email"] not in {
            "manager@workpilot.ai",
            "dev1@workpilot.ai",
            "dev2@workpilot.ai",
        }
        for member in avail
    )
    employee_availability = next(
        member for member in avail
        if member["user"]["email"] == "availability.employee@example.com"
    )
    assert employee_availability["active_task_count"] == 1


def test_leave_review_recommends_approval_when_no_open_work_conflicts(
    client,
    manager_token,
    db_session,
):
    employee = User(
        email="leave-review.employee@example.com",
        hashed_password="not-used",
        full_name="Leave Review Employee",
        role=UserRole.EMPLOYEE.value,
        company_id=1,
        company_name="WorkPilot AI",
    )
    db_session.add(employee)
    db_session.flush()
    start = date.today() + timedelta(days=14)
    leave = LeaveRequest(
        user_id=employee.id,
        start_date=start,
        end_date=start + timedelta(days=2),
        reason="Private personal reason",
        status=LeaveStatus.PENDING.value,
    )
    db_session.add(leave)
    db_session.commit()

    response = client.get(
        f"/api/v1/leave-requests/{leave.id}/recommendation",
        headers={"Authorization": f"Bearer {manager_token}"},
    )

    assert response.status_code == 200, response.text
    result = response.json()
    assert result["recommendation"] == "APPROVE"
    assert result["open_task_count"] == 0
    assert any("No incomplete tasks" in reason for reason in result["reasons"])
    assert all("Private personal reason" not in reason for reason in result["reasons"])


def test_leave_review_flags_high_priority_work_due_during_absence(
    client,
    manager_token,
    db_session,
):
    employee = User(
        email="leave-review.critical@example.com",
        hashed_password="not-used",
        full_name="Critical Task Employee",
        role=UserRole.EMPLOYEE.value,
        company_id=1,
        company_name="WorkPilot AI",
    )
    db_session.add(employee)
    db_session.flush()
    start = date.today() + timedelta(days=10)
    leave = LeaveRequest(
        user_id=employee.id,
        start_date=start,
        end_date=start + timedelta(days=3),
        status=LeaveStatus.PENDING.value,
    )
    task = Task(
        project_id=1,
        title="Critical delivery task",
        assignee_id=employee.id,
        priority="CRITICAL",
        status=TaskStatus.IN_PROGRESS.value,
        estimated_hours=16,
        progress_pct=50,
        start_date=date.today(),
        due_date=start + timedelta(days=1),
    )
    db_session.add_all([leave, task])
    db_session.commit()

    response = client.get(
        f"/api/v1/leave-requests/{leave.id}/recommendation",
        headers={"Authorization": f"Bearer {manager_token}"},
    )

    assert response.status_code == 200, response.text
    result = response.json()
    assert result["recommendation"] == "REVIEW"
    assert result["open_task_count"] == 1
    assert result["remaining_hours"] == 8
    assert result["high_priority_due_tasks"] == 1
    assert any("high- or critical-priority" in reason for reason in result["reasons"])


def test_leave_review_flags_project_without_a_teammate_available_for_coverage(
    client,
    manager_token,
    db_session,
):
    employee = User(
        email="leave-review.coverage@example.com",
        hashed_password="not-used",
        full_name="Coverage Employee",
        role=UserRole.EMPLOYEE.value,
        company_id=1,
        company_name="WorkPilot AI",
    )
    db_session.add(employee)
    db_session.flush()
    start = date.today() + timedelta(days=14)
    project = Project(
        name="Single-owner coverage project",
        manager_id=1,
        company_id=1,
        status="ACTIVE",
        start_date=date.today(),
        target_end_date=start + timedelta(days=30),
    )
    leave = LeaveRequest(
        user_id=employee.id,
        start_date=start,
        end_date=start + timedelta(days=2),
        status=LeaveStatus.PENDING.value,
    )
    manager_leave = LeaveRequest(
        user_id=1,
        start_date=start,
        end_date=start + timedelta(days=2),
        status=LeaveStatus.APPROVED.value,
    )
    db_session.add_all([project, leave, manager_leave])
    db_session.flush()
    db_session.add(Task(
        project_id=project.id,
        title="Routine project task",
        assignee_id=employee.id,
        priority="LOW",
        status=TaskStatus.TODO.value,
        estimated_hours=4,
        start_date=date.today(),
        due_date=start + timedelta(days=10),
    ))
    db_session.commit()

    response = client.get(
        f"/api/v1/leave-requests/{leave.id}/recommendation",
        headers={"Authorization": f"Bearer {manager_token}"},
    )

    assert response.status_code == 200, response.text
    result = response.json()
    assert result["recommendation"] == "REVIEW"
    assert result["project_coverage"][0]["available_teammates"] == 0
    assert any("no other approved project teammate" in reason for reason in result["reasons"])


def test_employee_cannot_review_leave_recommendation(client, employee_token):
    response = client.get(
        "/api/v1/leave-requests/1/recommendation",
        headers={"Authorization": f"Bearer {employee_token}"},
    )

    assert response.status_code == 403
