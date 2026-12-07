"""Company-wide employee eligibility for recovery task reassignments."""

from __future__ import annotations

import re
from datetime import date
from typing import Any, Dict, List, Sequence

from app.services.recovery_scheduler import (
    capacity_hours,
    leave_days_by_user,
    remaining_hours,
    to_date,
)


def matching_skills(skills: Sequence[str], text: str) -> List[str]:
    matches: List[str] = []
    for skill in skills:
        cleaned = " ".join(str(skill).split())
        if not cleaned:
            continue
        trailing = r"(?![A-Za-z0-9+#])" if cleaned.casefold() == "c" else r"(?![A-Za-z0-9])"
        pattern = rf"(?<![A-Za-z0-9]){re.escape(cleaned)}{trailing}"
        if re.search(pattern, text, flags=re.IGNORECASE):
            matches.append(cleaned)
    return matches


def eligible_company_candidates(
    context: Dict[str, Any],
    leaves: Sequence[Dict[str, Any]],
    today: date,
) -> List[Dict[str, Any]]:
    """Return idle employees with a task skill match and enough spare capacity."""
    project_members = {
        int(member["user_id"])
        for member in context.get("members", [])
        if member.get("user_id") is not None
    }
    tasks = context.get("tasks", [])
    workload_by_user = context.get("company_workload_by_user", {})
    target_end = date.fromisoformat(str(context.get("target_end_date") or today))
    leave_days = leave_days_by_user(leaves)
    result: List[Dict[str, Any]] = []

    for employee in context.get("company_employees", []):
        user_id = int(employee["user_id"])
        if user_id in project_members or int(employee.get("active_project_count") or 0) > 0:
            continue

        capacity = capacity_hours(
            user_id,
            today,
            max(target_end, today),
            leave_days,
        )
        committed = float(employee.get("company_remaining_hours") or 0.0)
        if capacity <= committed:
            continue

        matched_by_task = employee.get("matched_skills_by_task") or {}
        eligible_task_ids = []
        task_window_capacity = {}
        task_window_workload = {}
        company_tasks = workload_by_user.get(str(user_id), {}).get("tasks", [])
        for task in tasks:
            task_id = int(task["id"])
            if not matched_by_task.get(str(task_id)) and not matched_by_task.get(task_id):
                continue
            if task.get("status") == "COMPLETED" or task.get("assignee_id") == user_id:
                continue

            window_start = max(to_date(task.get("start_date")) or today, today)
            window_end = max(to_date(task.get("due_date")) or window_start, window_start)
            window_capacity = capacity_hours(
                user_id, window_start, window_end, leave_days
            )
            window_committed = 0.0
            for other in company_tasks:
                if other.get("id") == task_id or other.get("status") == "COMPLETED":
                    continue
                other_start = max(to_date(other.get("start_date")) or today, today)
                other_end = max(to_date(other.get("due_date")) or other_start, other_start)
                if other_end < window_start or other_start > window_end:
                    continue
                window_committed += remaining_hours(other)

            needed = remaining_hours(task)
            if committed + needed > capacity or window_committed + needed > window_capacity:
                continue

            current_assignee = task.get("assignee_id")
            current_workload = workload_by_user.get(str(current_assignee), {})
            current_hours = current_workload.get("remaining_hours")
            if current_assignee is not None and current_hours is not None:
                if committed >= float(current_hours):
                    continue
            eligible_task_ids.append(task_id)
            task_window_capacity[str(task_id)] = window_capacity
            task_window_workload[str(task_id)] = round(window_committed, 2)

        if not eligible_task_ids:
            continue

        result.append({
            "user_id": user_id,
            "name": employee.get("name"),
            "skills": employee.get("skills") or [],
            "active_project_count": int(employee.get("active_project_count") or 0),
            "company_open_task_count": int(employee.get("company_open_task_count") or 0),
            "company_remaining_hours": round(committed, 2),
            "capacity_hours_until_target": capacity,
            "utilization_pct": round(committed / capacity * 100.0, 1) if capacity else None,
            "matched_skills_by_task": matched_by_task,
            "eligible_task_ids": eligible_task_ids,
            "task_window_capacity_by_task": task_window_capacity,
            "task_window_workload_by_task": task_window_workload,
        })

    return sorted(
        result,
        key=lambda employee: (
            employee["utilization_pct"] if employee["utilization_pct"] is not None else 100.0,
            employee["company_remaining_hours"],
            employee["user_id"],
        ),
    )


def company_tasks_for_simulation(
    context: Dict[str, Any],
    user_ids: Sequence[int],
) -> List[Dict[str, Any]]:
    """Reserve selected employees' existing company work in the after-plan simulation."""
    project_id = context.get("project_id")
    company_workload = context.get("company_workload_by_user", {})
    reserved: List[Dict[str, Any]] = []
    synthetic_id = -1

    for user_id in set(user_ids):
        workload = company_workload.get(str(user_id), {})
        for task in workload.get("tasks", []):
            if task.get("project_id") == project_id or task.get("status") == "COMPLETED":
                continue
            reserved.append({
                "id": synthetic_id,
                "title": "Existing company workload",
                "assignee_id": user_id,
                "assignee_name": None,
                "status": task.get("status"),
                "priority": task.get("priority"),
                "estimated_hours": task.get("estimated_hours"),
                "progress_pct": task.get("progress_pct"),
                "start_date": task.get("start_date"),
                "due_date": task.get("due_date"),
                "is_blocked": task.get("is_blocked"),
                "prerequisites": [],
            })
            synthetic_id -= 1
    return reserved
