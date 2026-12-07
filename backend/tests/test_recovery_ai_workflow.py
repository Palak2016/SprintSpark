"""End-to-end recovery planning: AI path, validation, approval,
authorization, timeline date changes and analytics.

The model is always faked here; no network calls are made.
"""

from datetime import date, timedelta

import pytest

from app.core.security import create_access_token
from app.models.audit import AuditEvent
from app.models.company import Company
from app.models.leave import LeaveRequest, LeaveStatus
from app.models.project import Project, ProjectMember
from app.models.recovery import ProposalStatus, RecoveryProposal
from app.models.task import Task, TaskDependency, TaskStatus
from app.models.user import User, UserRole
from app.models.work_log import DailyUpdate
from app.services import recovery_ai_planner, recovery_graph
from app.services.llm_client import LLMConfig, LLMError, LLMResult
from app.services.recovery_resources import (
    company_tasks_for_simulation,
    eligible_company_candidates,
)
from app.services.recovery_scheduler import deterministic_findings, simulate_schedule

FAKE_CONFIG = LLMConfig("openai", "gpt-test", "sk-test", "https://api.openai.com/v1", 5)


def _auth(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def scenario(db_session):
    """An isolated at-risk project managed by user 1 (the seeded manager)."""
    today = date.today()
    suffix = str(id(db_session))[-6:]
    asha = User(email=f"asha.{suffix}@example.com", hashed_password="x",
                full_name="Asha Iyer", role=UserRole.EMPLOYEE.value,
                company_id=1, company_name="WorkPilot AI")
    ben = User(email=f"ben.{suffix}@example.com", hashed_password="x",
               full_name="Ben Okafor", role=UserRole.EMPLOYEE.value,
               company_id=1, company_name="WorkPilot AI")
    db_session.add_all([asha, ben])
    db_session.flush()
    project = Project(name=f"Recovery scenario {suffix}",
                      description="Integrate payment processing with the checkout experience.",
                      manager_id=1,
                      company_id=1,
                      start_date=today - timedelta(days=10),
                      target_end_date=today + timedelta(days=12))
    db_session.add(project)
    db_session.flush()
    db_session.add_all([
        ProjectMember(project_id=project.id, user_id=asha.id, role_in_project="Engineer"),
        ProjectMember(project_id=project.id, user_id=ben.id, role_in_project="Engineer"),
    ])
    blocked = Task(project_id=project.id, title="Payments API", assignee_id=asha.id,
                   description="Implement payment authorization and validate sandbox transactions.",
                   status=TaskStatus.BLOCKED.value, priority="CRITICAL",
                   estimated_hours=10, progress_pct=20, is_blocked=True,
                   blocker_reason="Waiting for sandbox credentials",
                   start_date=today - timedelta(days=1), due_date=today + timedelta(days=3))
    follow = Task(project_id=project.id, title="Checkout UI", assignee_id=ben.id,
                  status=TaskStatus.TODO.value, priority="HIGH", estimated_hours=12,
                  start_date=today + timedelta(days=4), due_date=today + timedelta(days=9))
    db_session.add_all([blocked, follow])
    db_session.flush()
    db_session.add(TaskDependency(task_id=follow.id, prerequisite_task_id=blocked.id))
    db_session.add(LeaveRequest(user_id=ben.id, start_date=today + timedelta(days=5),
                                end_date=today + timedelta(days=6), reason="Private",
                                status=LeaveStatus.APPROVED.value))
    db_session.commit()
    yield {"project": project, "asha": asha, "ben": ben, "blocked": blocked, "follow": follow}

    # Leave nothing pending so other tests only see their own proposals.
    db_session.query(RecoveryProposal).filter(
        RecoveryProposal.project_id == project.id,
        RecoveryProposal.status == ProposalStatus.PENDING_APPROVAL.value,
    ).update({RecoveryProposal.status: ProposalStatus.REJECTED.value}, synchronize_session=False)
    db_session.commit()


def _fake_model(scenario):
    def model(system_prompt, user_prompt):
        assert "Private" not in user_prompt  # leave reasons are never sent
        assert "@example.com" not in user_prompt  # nor email addresses
        assert "Integrate payment processing" in user_prompt
        assert "Implement payment authorization" in user_prompt
        assert "sandbox testing is blocked" in user_prompt
        return LLMResult("openai", "gpt-test-0001", {
            "delay_explanation": "Payments API is blocked and Ben is on leave during Checkout UI.",
            "recommended_strategy_id": "S1",
            "recommendation_reason": "Moves Checkout UI to someone available.",
            "strategies": [{
                "strategy_id": "S1", "name": "Cover the leave", "approach": "REASSIGN",
                "summary": "Reassign Checkout UI and escalate the blocker.",
                "benefits": ["Avoids idle days"], "trade_offs": ["Asha takes on more work"],
                "assumptions": ["Credentials arrive within two days"], "risks": ["Context switching"],
                "actions": [
                    {"action_type": "REASSIGN", "task_id": scenario["follow"].id,
                     "proposed_values": {"assignee_id": scenario["asha"].id},
                     "reason": "Ben has approved leave inside the task window."},
                    {"action_type": "ESCALATE_BLOCKER", "task_id": scenario["blocked"].id,
                     "proposed_values": {"blocker_reason": "Escalate sandbox credentials to vendor"},
                     "reason": "Critical path is blocked."},
                    {"action_type": "REASSIGN", "task_id": scenario["blocked"].id,
                     "proposed_values": {"assignee_id": 987654},
                     "reason": "Invented person"},
                ],
            }],
        }, 87)
    return model


def _generate(client, token, project_id):
    return client.post(f"/api/v1/projects/{project_id}/recovery-proposals/generate", headers=_auth(token))


def test_context_finds_idle_skill_matched_employee_and_excludes_busy_employee(
    db_session, scenario
):
    suffix = str(id(db_session))[-6:]
    idle = User(
        email=f"idle.{suffix}@example.com",
        hashed_password="x",
        full_name="Cara Lin",
        role=UserRole.EMPLOYEE.value,
        company_id=1,
        company_name="WorkPilot AI",
        skills="payment processing",
    )
    busy = User(
        email=f"busy.{suffix}@example.com",
        hashed_password="x",
        full_name="Dev Shah",
        role=UserRole.EMPLOYEE.value,
        company_id=1,
        company_name="WorkPilot AI",
        skills="payment processing",
    )
    db_session.add_all([idle, busy])
    db_session.flush()
    other_project = Project(
        name=f"Other active work {suffix}",
        description="Payment support",
        manager_id=1,
        company_id=1,
        start_date=date.today(),
        target_end_date=date.today() + timedelta(days=30),
    )
    db_session.add(other_project)
    db_session.flush()
    db_session.add_all([
        ProjectMember(
            project_id=other_project.id,
            user_id=busy.id,
            role_in_project="Engineer",
        ),
        Task(
            project_id=other_project.id,
            title="Payment support",
            assignee_id=busy.id,
            status=TaskStatus.IN_PROGRESS.value,
            priority="MEDIUM",
            estimated_hours=20,
            progress_pct=0,
            start_date=date.today(),
            due_date=date.today() + timedelta(days=7),
        ),
    ])
    db_session.flush()

    collected = recovery_graph.context_collector_node(
        {"project_id": scenario["project"].id, "today": date.today().isoformat()},
        db_session,
    )
    context = collected["project_context"]
    leaves = recovery_graph.leave_impact_node(
        {"project_context": context}, db_session
    )["leave_impact"]["approved_leaves"]
    candidates = eligible_company_candidates(context, leaves, date.today())

    assert [candidate["user_id"] for candidate in candidates] == [idle.id]
    assert scenario["follow"].id in candidates[0]["eligible_task_ids"]
    assert candidates[0]["company_remaining_hours"] == 0
    assert candidates[0]["capacity_hours_until_target"] > 0
    findings = deterministic_findings(
        context["tasks"],
        context["members"],
        leaves,
        date.today(),
        context["target_end_date"],
    )
    facts = recovery_ai_planner.build_facts(
        context,
        leaves,
        findings,
        date.today(),
        {"risk_level": "HIGH", "score": 70, "triggered_rules": []},
    )
    assert facts["available_employees"][0]["user_id"] == idle.id
    assert "payment processing" in facts["available_employees"][0]["matched_skills_by_task"][
        str(scenario["follow"].id)
    ]


def test_external_company_work_is_reserved_in_reassignment_schedule():
    today = date(2026, 10, 19)
    task = {
        "id": 1,
        "title": "Payment integration",
        "assignee_id": 12,
        "status": "TODO",
        "priority": "HIGH",
        "estimated_hours": 12,
        "progress_pct": 0,
        "start_date": "2026-10-19",
        "due_date": "2026-10-23",
        "is_blocked": False,
        "prerequisites": [],
    }
    context = {
        "project_id": 1,
        "company_workload_by_user": {
            "12": {
                "tasks": [{
                    "id": 99,
                    "project_id": 2,
                    "status": "IN_PROGRESS",
                    "priority": "CRITICAL",
                    "estimated_hours": 18,
                    "progress_pct": 0,
                    "start_date": "2026-10-19",
                    "due_date": "2026-10-21",
                    "is_blocked": False,
                }],
            },
        },
    }

    before = simulate_schedule([task], [], today, "2026-10-23")
    reserved = company_tasks_for_simulation(context, [12])
    after = simulate_schedule(
        [task, *reserved],
        [],
        today,
        "2026-10-23",
        report_task_ids={task["id"]},
    )

    assert len(after["tasks"]) == 1
    assert after["tasks"][0]["task_id"] == task["id"]
    assert after["projected_completion"] > before["projected_completion"]


def test_approval_adds_external_employee_to_project_when_reassigned(
    client, manager_token, db_session, scenario
):
    suffix = str(id(db_session))[-6:]
    idle = User(
        email=f"recovery-idle.{suffix}@example.com",
        hashed_password="x",
        full_name="Cara Lin",
        role=UserRole.EMPLOYEE.value,
        company_id=1,
        company_name="WorkPilot AI",
        skills="payment processing",
    )
    db_session.add(idle)
    db_session.flush()
    proposal = RecoveryProposal(
        project_id=scenario["project"].id,
        title="Balance payment work",
        summary="Move a matching task to the idle employee.",
        proposed_actions=[{
            "action_id": "reassign-1",
            "action_type": "REASSIGN",
            "task_id": scenario["follow"].id,
            "task_title": scenario["follow"].title,
            "original_values": {
                "assignee_id": scenario["ben"].id,
                "assignee_name": scenario["ben"].full_name,
            },
            "proposed_values": {"assignee_id": idle.id},
            "reason": "The employee has matching skills and spare capacity.",
            "expected_impact": "Reduces company workload imbalance before the task deadline.",
            "source": "AI",
            "is_advisory": False,
            "validation": {"status": "VALID", "errors": [], "warnings": []},
        }],
        rationale="An available employee has matching skills and company-wide capacity.",
        assumptions=[],
        status=ProposalStatus.PENDING_APPROVAL.value,
        generation_trace={},
    )
    db_session.add(proposal)
    db_session.commit()
    db_session.refresh(proposal)

    response = client.post(
        f"/api/v1/recovery-proposals/{proposal.id}/decide",
        headers=_auth(manager_token),
        json={"decision": "APPROVED"},
    )

    assert response.status_code == 200
    task = db_session.get(Task, scenario["follow"].id)
    db_session.refresh(task)
    membership = db_session.query(ProjectMember).filter_by(
        project_id=scenario["project"].id,
        user_id=idle.id,
    ).first()
    assert task.assignee_id == idle.id
    assert membership is not None
    applied = response.json()["applied_changes"][0]
    assert applied["after"]["project_member_added"] is True


def test_low_risk_only_skips_planning_when_employee_context_is_absent():
    state = {
        "risk_analysis": {"risk_level": "LOW", "triggered_rules": []},
        "findings": {"schedule": {"feasible": True}},
        "project_context": {"focus_contexts": [], "recent_daily_updates": []},
    }

    assert recovery_graph._recovery_needed(state)

    state["project_context"]["focus_contexts"] = [
        {"task_id": 1, "context": "Blocked while waiting for API access."}
    ]
    assert recovery_graph._recovery_needed(state) is None

    state["project_context"]["focus_contexts"] = []
    state["project_context"]["recent_daily_updates"] = [
        {"task_id": 1, "update_notes": "Unable to test the integration."}
    ]
    assert recovery_graph._recovery_needed(state) is None


def test_low_risk_still_reviews_a_matching_idle_company_employee():
    state = {
        "today": "2026-10-19",
        "risk_analysis": {"risk_level": "LOW", "triggered_rules": []},
        "findings": {"schedule": {"feasible": True}},
        "leave_impact": {"approved_leaves": []},
        "project_context": {
            "target_end_date": "2026-11-13",
            "focus_contexts": [],
            "recent_daily_updates": [],
            "members": [{"user_id": 10, "name": "Asha", "role": "Engineer"}],
            "tasks": [{
                "id": 1,
                "title": "Payment API",
                "assignee_id": 10,
                "status": "TODO",
                "estimated_hours": 12,
                "progress_pct": 0,
                "start_date": "2026-10-19",
                "due_date": "2026-10-23",
                "is_blocked": False,
            }],
            "company_workload_by_user": {
                "10": {"remaining_hours": 20, "tasks": []},
                "12": {"remaining_hours": 0, "tasks": []},
            },
            "company_employees": [{
                "user_id": 12,
                "name": "Cara",
                "skills": ["Python"],
                "active_project_count": 0,
                "company_open_task_count": 0,
                "company_remaining_hours": 0,
                "matched_skills_by_task": {"1": ["Python"]},
            }],
        },
    }

    assert recovery_graph._recovery_needed(state) is None


def test_low_risk_planner_reviews_employee_context_and_can_return_no_action(
    monkeypatch,
):
    seen_prompts = []

    def no_action_model(_system_prompt, user_prompt):
        seen_prompts.append(user_prompt)
        return LLMResult(
            "openai",
            "gpt-test",
            {
                "delay_explanation": "No actionable issue was found.",
                "recommended_strategy_id": "",
                "recommendation_reason": "",
                "strategies": [],
            },
            10,
        )

    monkeypatch.setattr(recovery_graph, "resolve_config", lambda: FAKE_CONFIG)
    state = {
        "today": date.today().isoformat(),
        "executed_nodes": [],
        "risk_analysis": {"risk_level": "LOW", "score": 5, "triggered_rules": []},
        "findings": {
            "_simulation": {"tasks": []},
            "workload": [],
            "schedule": {"feasible": True},
        },
        "leave_impact": {"approved_leaves": []},
        "project_context": {
            "project_id": 10,
            "project_name": "Employee support",
            "tasks": [],
            "members": [],
            "focus_contexts": [{
                "task_id": 1,
                "reason": "Tooling issue",
                "context": "The employee is blocked waiting for test credentials.",
            }],
            "recent_daily_updates": [{
                "task_id": 1,
                "date": date.today().isoformat(),
                "is_blocked": True,
                "update_notes": "Cannot validate the integration without credentials.",
                "blocker_notes": "Waiting for test credentials.",
            }],
        },
    }

    result = recovery_graph.recovery_planner_node(state, llm=no_action_model)

    assert result["status"] == "NO_ACTION_NEEDED"
    assert result["llm_trace"]["invoked"] is True
    assert "test credentials" in seen_prompts[0]
    assert "reviewed" in result["error"]


def test_ai_generation_is_traced_and_invalid_ai_actions_are_rejected(
    client, manager_token, db_session, scenario, monkeypatch
):
    db_session.add(DailyUpdate(
        task_id=scenario["blocked"].id,
        user_id=scenario["asha"].id,
        progress_pct=20,
        is_blocked=True,
        blocker_notes="Waiting for sandbox credentials",
        update_notes="Added the authorization request schema; sandbox testing is blocked.",
        date=date.today(),
    ))
    db_session.flush()
    monkeypatch.setattr(recovery_graph, "resolve_config", lambda: FAKE_CONFIG)
    monkeypatch.setattr(recovery_ai_planner, "call_json_model", _fake_model(scenario))

    response = _generate(client, manager_token, scenario["project"].id)
    assert response.status_code == 200
    proposal = response.json()
    trace = proposal["generation_trace"]

    assert proposal["status"] == "PENDING_APPROVAL"
    assert trace["generation_mode"] == "AI_HYBRID"
    assert trace["llm"]["invoked"] is True
    assert trace["llm"]["status"] == "SUCCEEDED"
    assert trace["llm"]["provider"] == "openai"
    assert trace["llm"]["model"] == "gpt-test-0001"
    assert trace["run_id"]
    assert trace["graph_nodes"] == [
        "context_collector", "risk_analyzer", "leave_impact", "schedule_analyzer",
        "recovery_planner", "output_validator", "approval_queue",
    ]
    assert proposal["title"].startswith("AI recovery plan")
    assert {a["source"] for a in proposal["proposed_actions"]} == {"AI"}
    assert all(a["validation"]["status"] in ("VALID", "ADVISORY") for a in proposal["proposed_actions"])
    assert not any(a["proposed_values"].get("assignee_id") == 987654 for a in proposal["proposed_actions"])
    assert any(r["task_id"] == scenario["blocked"].id and r["source"] == "AI"
               for r in trace["rejected_actions"])
    comparison = trace["schedule_comparison"]
    assert comparison["before"]["projected_completion"]
    assert comparison["after"]["projected_completion"]
    assert "not a measured result" in comparison["label"]
    assert all(s["source"] == "AI" for s in trace["strategies"])
    db_session.refresh(scenario["follow"])
    assert scenario["follow"].assignee_id == scenario["ben"].id
    assert "sk-test" not in response.text

    audit = db_session.query(AuditEvent).filter(
        AuditEvent.project_id == scenario["project"].id,
        AuditEvent.event_type == "RECOVERY_PROPOSAL_GENERATED",
    ).first()
    assert audit.metadata_json["llm_invoked"] is True
    assert audit.metadata_json["model"] == "gpt-test-0001"


def test_model_failure_saves_validated_rule_based_fallback(
    client, manager_token, db_session, scenario, monkeypatch, caplog,
):
    def broken(system_prompt, user_prompt):
        raise LLMError("TIMEOUT", "openai did not respond within 5s.", "openai", "gpt-test", 5000)

    monkeypatch.setattr(recovery_graph, "resolve_config", lambda: FAKE_CONFIG)
    monkeypatch.setattr(recovery_ai_planner, "call_json_model", broken)

    before = db_session.query(RecoveryProposal).filter_by(
        project_id=scenario["project"].id,
    ).count()
    response = _generate(client, manager_token, scenario["project"].id)
    assert response.status_code == 200
    proposal = response.json()
    trace = proposal["generation_trace"]
    assert proposal["status"] == "PENDING_APPROVAL"
    assert trace["generation_mode"] == "RULE_BASED_FALLBACK"
    assert trace["llm"]["status"] == "FAILED"
    assert trace["llm"]["error_category"] == "TIMEOUT"
    assert proposal["proposed_actions"]
    assert {action["source"] for action in proposal["proposed_actions"]} == {"RULE"}
    assert all(
        action["validation"]["status"] in ("VALID", "ADVISORY")
        for action in proposal["proposed_actions"]
    )
    assert "provider=openai model=gpt-test category=TIMEOUT latency_ms=5000" in caplog.text
    assert db_session.query(RecoveryProposal).filter_by(
        project_id=scenario["project"].id,
    ).count() == before + 1


def test_invalid_ai_actions_return_503_without_saving(client, manager_token, db_session, scenario, monkeypatch):
    def invalid_plan(system_prompt, user_prompt):
        return LLMResult("openai", "gpt-test", {
            "delay_explanation": "A task needs attention.",
            "recommended_strategy_id": "S1",
            "recommendation_reason": "The strategy is based on current project facts.",
            "strategies": [{
                "strategy_id": "S1",
                "name": "Invalid test plan",
                "approach": "MIXED",
                "summary": "This plan refers to a nonexistent task.",
                "actions": [{
                    "action_type": "REASSIGN",
                    "task_id": 987654,
                    "proposed_values": {"assignee_id": scenario["asha"].id},
                    "reason": "The referenced task is not part of this project.",
                }],
            }],
        }, 10)

    monkeypatch.setattr(recovery_graph, "resolve_config", lambda: FAKE_CONFIG)
    monkeypatch.setattr(recovery_ai_planner, "call_json_model", invalid_plan)
    before = db_session.query(RecoveryProposal).filter(
        RecoveryProposal.project_id == scenario["project"].id).count()

    response = _generate(client, manager_token, scenario["project"].id)
    assert response.status_code == 503
    assert "No recovery strategy produced actions" in response.json()["detail"]
    assert db_session.query(RecoveryProposal).filter(
        RecoveryProposal.project_id == scenario["project"].id).count() == before


def test_without_a_key_returns_503_without_a_rule_based_plan(
    client,
    manager_token,
    db_session,
    scenario,
    monkeypatch,
):
    monkeypatch.setattr(recovery_graph, "resolve_config", lambda: None)
    before = db_session.query(RecoveryProposal).filter(
        RecoveryProposal.project_id == scenario["project"].id).count()
    response = _generate(client, manager_token, scenario["project"].id)

    assert response.status_code == 503
    assert "configure an LLM provider" in response.json()["detail"]
    assert db_session.query(RecoveryProposal).filter(
        RecoveryProposal.project_id == scenario["project"].id).count() == before


def test_planner_status_never_advertises_rule_fallback(client, manager_token):
    response = client.get(
        "/api/v1/recovery-planner/status",
        headers=_auth(manager_token),
    )

    assert response.status_code == 200
    assert response.json()["mode_when_recovery_needed"] == "AI_UNAVAILABLE"
    assert response.json()["llm_configured"] is False


def test_new_proposal_supersedes_older_pending_one(client, manager_token, db_session, scenario):
    first = _generate(client, manager_token, scenario["project"].id).json()
    second = _generate(client, manager_token, scenario["project"].id).json()
    old = db_session.get(RecoveryProposal, first["id"])
    db_session.refresh(old)
    assert old.status == ProposalStatus.SUPERSEDED.value
    assert second["status"] == "PENDING_APPROVAL"


def test_approval_is_blocked_when_project_data_changed(client, manager_token, db_session, scenario):
    proposal = _generate(client, manager_token, scenario["project"].id).json()
    assert any(a["task_id"] == scenario["blocked"].id for a in proposal["proposed_actions"])

    # The blocker gets cleared after the proposal was generated.
    cleared = client.post(f"/api/v1/tasks/{scenario['blocked'].id}/blocker",
                          headers=_auth(manager_token), json={"is_blocked": False})
    assert cleared.status_code == 200

    response = client.post(f"/api/v1/recovery-proposals/{proposal['id']}/decide",
                           headers=_auth(manager_token), json={"decision": "APPROVED"})
    assert response.status_code == 409
    detail = response.json()["detail"]
    assert "Nothing was applied" in detail["message"]
    assert detail["stale_actions"]

    record = db_session.get(RecoveryProposal, proposal["id"])
    db_session.refresh(record)
    assert record.status == ProposalStatus.PENDING_APPROVAL.value
    task = db_session.get(Task, scenario["follow"].id)
    db_session.refresh(task)
    assert task.assignee_id == scenario["ben"].id  # reassignment not applied


def test_approval_applies_validated_actions_and_records_execution(client, manager_token, db_session, scenario):
    proposal = _generate(client, manager_token, scenario["project"].id).json()
    response = client.post(f"/api/v1/recovery-proposals/{proposal['id']}/decide",
                           headers=_auth(manager_token), json={"decision": "APPROVED"})
    assert response.status_code == 200
    decision = response.json()
    applied = [a for a in proposal["proposed_actions"] if not a["is_advisory"]]
    assert decision["execution_report"]["status"] == "SUCCEEDED"
    assert decision["execution_report"]["applied_count"] == len(applied)
    assert len(decision["applied_changes"]) == len(applied)

    reassign = next((a for a in applied if a["action_type"] == "REASSIGN"), None)
    if reassign:
        task = db_session.get(Task, reassign["task_id"])
        db_session.refresh(task)
        assert task.assignee_id == reassign["proposed_values"]["assignee_id"]


def test_managers_can_only_view_company_projects(client, employee_token, db_session, scenario):
    other_company = Company(name="Other Recovery Company", join_code="OTHERREC")
    db_session.add(other_company)
    db_session.flush()
    other = User(email=f"other.mgr.{scenario['project'].id}@example.com", hashed_password="x",
                 full_name="Other Manager", role=UserRole.MANAGER.value,
                 company_id=other_company.id, company_name=other_company.name)
    db_session.add(other)
    db_session.commit()
    other_token = create_access_token(subject=other.id, role="MANAGER")
    manager_token = create_access_token(subject=1, role="MANAGER")
    proposal = _generate(client, manager_token, scenario["project"].id).json()

    assert client.get(f"/api/v1/projects/{scenario['project'].id}/recovery-proposals",
                      headers=_auth(other_token)).status_code == 403
    assert client.get(f"/api/v1/projects/{scenario['project'].id}/recovery-proposals",
                      headers=_auth(employee_token)).status_code == 403
    assert _generate(client, other_token, scenario["project"].id).status_code == 403
    assert client.post(f"/api/v1/recovery-proposals/{proposal['id']}/decide",
                       headers=_auth(other_token), json={"decision": "APPROVED"}).status_code == 403


def test_timeline_date_changes_are_validated(client, manager_token, employee_token, scenario):
    blocked, follow = scenario["blocked"], scenario["follow"]
    original_start = blocked.start_date
    original_due = blocked.due_date
    url = f"/api/v1/tasks/{blocked.id}"

    inverted = client.put(url, headers=_auth(manager_token), json={
        "start_date": str(original_due), "due_date": str(original_start - timedelta(days=1))})
    assert inverted.status_code == 400

    past_dependent = client.put(url, headers=_auth(manager_token), json={
        "due_date": str(follow.due_date + timedelta(days=1))})
    assert past_dependent.status_code == 409
    assert past_dependent.json()["detail"]["conflicts"][0]["task_id"] == follow.id

    assert client.put(url, headers=_auth(employee_token), json={
        "due_date": str(original_due + timedelta(days=1))}).status_code == 403

    moved = client.put(url, headers=_auth(manager_token), json={
        "start_date": str(original_start + timedelta(days=1)),
        "due_date": str(original_due + timedelta(days=1))})
    assert moved.status_code == 200
    assert moved.json()["due_date"] == str(original_due + timedelta(days=1))


def test_project_analytics_use_real_records(client, manager_token, db_session, scenario):
    other_company = Company(
        name="Analytics Outsider Company",
        join_code=f"ANALYTICS{scenario['project'].id}",
    )
    db_session.add(other_company)
    db_session.flush()
    url = f"/api/v1/analytics/projects/{scenario['project'].id}"
    data = client.get(url, headers=_auth(manager_token)).json()
    counts = {row["status"]: row["count"] for row in data["status_distribution"]}
    assert counts == {"TODO": 1, "IN_PROGRESS": 0, "BLOCKED": 1, "COMPLETED": 0}
    assert data["progress_trend"]["available"] is False
    names = {row["name"] for row in data["workload"]["members"]}
    assert {"Asha Iyer", "Ben Okafor"} <= names
    assert data["projection"]["projected_completion"]

    db_session.add(DailyUpdate(task_id=scenario["blocked"].id, user_id=scenario["asha"].id,
                               progress_pct=20, date=date.today()))
    db_session.commit()
    trend = client.get(url, headers=_auth(manager_token)).json()["progress_trend"]
    assert trend["available"] is True
    assert trend["tasks_included"] == 1
    assert trend["points"][-1]["actual_pct"] == 20.0

    outsider = User(email=f"outsider.{scenario['project'].id}@example.com", hashed_password="x",
                    full_name="Outsider", role=UserRole.EMPLOYEE.value,
                    company_id=other_company.id, company_name=other_company.name)
    db_session.add(outsider)
    db_session.commit()
    token = create_access_token(subject=outsider.id, role="EMPLOYEE")
    assert client.get(url, headers=_auth(token)).status_code == 403


def test_portfolio_health_lists_managed_projects(client, manager_token, scenario):
    data = client.get("/api/v1/analytics/portfolio", headers=_auth(manager_token)).json()
    ids = {p["project_id"] for p in data["projects"]}
    assert scenario["project"].id in ids
    assert sum(row["count"] for row in data["distribution"]) == len(data["projects"])
