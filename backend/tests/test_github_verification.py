from types import SimpleNamespace


def _auth(token):
    return {"Authorization": f"Bearer {token}"}


def test_github_commit_url_accepts_any_owner_repo_and_commit_page_suffix():
    from app.services.github_verifier import parse_github_commit_url

    url = (
        "https://github.com/acme-platform/issue_tracker/commit/"
        "abcdef1234567890?diff=split#diff-example"
    )

    assert parse_github_commit_url(url) == (
        "acme-platform",
        "issue_tracker",
        "abcdef1234567890",
    )


def test_github_commit_verification_returns_factual_details_without_scoring(
    client,
    employee_token,
    manager_token,
    monkeypatch,
):
    from app.api.v1 import work_logs
    from app.services import github_verifier

    monkeypatch.setattr(
        work_logs,
        "estimate_task_progress",
        lambda task, _notes: (max(task.progress_pct, 55), "AI estimate: API changes implemented."),
    )
    tasks_resp = client.get("/api/v1/tasks?project_id=1&assignee_id=2", headers=_auth(employee_token))
    assert tasks_resp.status_code == 200
    task = tasks_resp.json()[0]

    commit_url = "https://github.com/acme/sprintspark/commit/abcdef1234567890"
    sub_resp = client.post(
        "/api/v1/daily-updates",
        headers=_auth(employee_token),
        json={
            "task_id": task["id"],
            "update_notes": "Implemented read-only commit inspection.",
            "github_commit_url": commit_url,
        },
    )
    assert sub_resp.status_code == 201
    update_id = sub_resp.json()["id"]

    class FakeGitHubClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def get(self, url, headers=None):
            if url.endswith("/commits/abcdef1234567890"):
                return SimpleNamespace(
                    status_code=200,
                    is_success=True,
                    raise_for_status=lambda: None,
                    json=lambda: {
                        "sha": "abcdef1234567890abcdef1234567890abcdef12",
                        "html_url": commit_url,
                        "commit": {
                            "message": "feat: add company notification dispatcher",
                            "author": {
                                "name": "Elena Rostova",
                                "email": "dev1@workpilot.ai",
                                "date": "2026-12-03T08:30:00Z",
                            },
                            "committer": {
                                "name": "Elena Rostova",
                                "date": "2026-12-03T08:31:00Z",
                            },
                            "verification": {"verified": True},
                        },
                        "author": {"login": "elena-dev"},
                        "parents": [{"sha": "1111111111111111111111111111111111111111"}],
                        "stats": {"additions": 42, "deletions": 7, "total": 49},
                        "files": [
                            {
                                "filename": "backend/app/services/notification_dispatcher.py",
                                "status": "added",
                                "additions": 42,
                                "deletions": 7,
                                "changes": 49,
                                "patch": "@@ -0,0 +1,4 @@\n+def notify():\n+    return True",
                            }
                        ],
                    },
                )
            if url.endswith("/repos/acme/sprintspark"):
                return SimpleNamespace(
                    status_code=200,
                    is_success=True,
                    json=lambda: {
                        "full_name": "acme/sprintspark",
                        "html_url": "https://github.com/acme/sprintspark",
                        "private": False,
                        "default_branch": "main",
                    },
                )
            raise AssertionError(f"Unexpected GitHub URL: {url}")

    monkeypatch.setattr(github_verifier.httpx, "Client", FakeGitHubClient)

    verify_resp = client.get(
        f"/api/v1/daily-updates/{update_id}/github-verification",
        headers=_auth(manager_token),
    )
    assert verify_resp.status_code == 200
    payload = verify_resp.json()
    assert payload["verified"] is True
    assert payload["status"] == "VERIFIED"
    assert payload["repository"]["full_name"] == "acme/sprintspark"
    assert payload["repository"]["default_branch"] == "main"
    assert payload["commit"]["short_sha"] == "abcdef1"
    assert payload["commit"]["author_login"] == "elena-dev"
    assert payload["commit"]["authored_at"] == "2026-12-03T08:30:00Z"
    assert payload["stats"] == {"additions": 42, "deletions": 7, "total": 49, "files_changed": 1}
    assert len(payload["files"]) == 1
    assert payload["files"][0]["filename"] == "backend/app/services/notification_dispatcher.py"
    assert "+def notify():" in payload["files"][0]["patch_preview"]
    # Ensure no automated employee scoring/ranking fields exist
    for forbidden_key in ("score", "rank", "rating", "grade", "performance_score"):
        assert forbidden_key not in payload
