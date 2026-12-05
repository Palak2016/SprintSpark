"""Read-only GitHub commit verification service for manager reviews.

Inspects commit links, repository details, timestamps, and factual code changes
via the GitHub REST API. Never mutates GitHub state and never scores, ranks,
or evaluates employees.
"""

from __future__ import annotations

from datetime import datetime, timezone
import logging
import re
from typing import Any, Optional
from urllib.parse import urlsplit

import httpx
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.company_notifications import GitHubCommitVerification
from app.models.work_log import DailyUpdate

logger = logging.getLogger(__name__)

_COMMIT_PATH_RE = re.compile(
    r"^/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)/commit/([0-9a-fA-F]{7,64})/?$"
)
MAX_FILES_INCLUDED = 25
MAX_PATCH_CHARS = 2000


def parse_github_commit_url(commit_url: str) -> tuple[str, str, str]:
    parsed = urlsplit((commit_url or "").strip())
    if (
        parsed.scheme != "https"
        or parsed.netloc.lower() != "github.com"
        or parsed.query
        or parsed.fragment
    ):
        raise ValueError("Only HTTPS github.com commit URLs are supported.")
    match = _COMMIT_PATH_RE.fullmatch(parsed.path)
    if not match:
        raise ValueError("Invalid GitHub commit URL format.")
    owner, repo, sha = match.group(1), match.group(2), match.group(3)
    return owner, repo, sha


def _github_headers() -> dict[str, str]:
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "WorkPilot-AI-ReadOnly-Verifier",
    }
    if settings.GITHUB_TOKEN:
        headers["Authorization"] = f"Bearer {settings.GITHUB_TOKEN}"
    return headers


def _fetch_from_github(owner: str, repo: str, sha: str) -> tuple[bool, str, str, dict[str, Any]]:
    base_url = settings.GITHUB_API_BASE_URL.rstrip("/")
    commit_api_url = f"{base_url}/repos/{owner}/{repo}/commits/{sha}"
    repo_api_url = f"{base_url}/repos/{owner}/{repo}"
    headers = _github_headers()

    try:
        with httpx.Client(timeout=settings.GITHUB_TIMEOUT_SECONDS) as client:
            commit_resp = client.get(commit_api_url, headers=headers)
            if commit_resp.status_code == 404:
                return (
                    False,
                    "NOT_FOUND",
                    "Commit or repository was not found on GitHub (or requires read-only token access).",
                    {},
                )
            if commit_resp.status_code == 401:
                return (
                    False,
                    "UNAUTHORIZED",
                    "GitHub rejected the configured read-only token.",
                    {},
                )
            if commit_resp.status_code == 403:
                remaining = commit_resp.headers.get("X-RateLimit-Remaining")
                if remaining == "0":
                    return (
                        False,
                        "RATE_LIMITED",
                        "GitHub API rate limit reached. Configure GITHUB_TOKEN or retry later.",
                        {},
                    )
                return (
                    False,
                    "UNAUTHORIZED",
                    "Access to this GitHub repository is forbidden without a read-only token.",
                    {},
                )
            commit_resp.raise_for_status()
            commit_data = commit_resp.json()

            repo_data: dict[str, Any] = {}
            try:
                repo_resp = client.get(repo_api_url, headers=headers)
                if repo_resp.is_success:
                    repo_data = repo_resp.json()
            except Exception:
                # Repository metadata is supplemental; commit inspection still succeeds.
                repo_data = {}
    except httpx.TimeoutException:
        return False, "ERROR", "Timed out while contacting GitHub API.", {}
    except Exception as exc:
        logger.warning("GitHub commit verification failed: %s", type(exc).__name__)
        return False, "ERROR", f"Unable to verify commit with GitHub: {type(exc).__name__}.", {}

    commit_obj = commit_data.get("commit") or {}
    author_meta = commit_obj.get("author") or {}
    committer_meta = commit_obj.get("committer") or {}
    verification_meta = commit_obj.get("verification") or {}
    author_user = commit_data.get("author") or {}
    stats_raw = commit_data.get("stats") or {}
    files_raw = commit_data.get("files") or []

    resolved_sha = str(commit_data.get("sha") or sha)
    files_list = [
        {
            "filename": str(f.get("filename") or ""),
            "status": str(f.get("status") or "modified"),
            "additions": int(f.get("additions") or 0),
            "deletions": int(f.get("deletions") or 0),
            "changes": int(f.get("changes") or 0),
            "patch_preview": (
                str(f["patch"])[:MAX_PATCH_CHARS]
                if isinstance(f.get("patch"), str)
                else None
            ),
        }
        for f in files_raw[:MAX_FILES_INCLUDED]
        if isinstance(f, dict)
    ]

    details = {
        "repository": {
            "owner": owner,
            "name": repo,
            "full_name": repo_data.get("full_name") or f"{owner}/{repo}",
            "html_url": repo_data.get("html_url") or f"https://github.com/{owner}/{repo}",
            "is_private": repo_data.get("private"),
            "default_branch": repo_data.get("default_branch"),
        },
        "commit": {
            "sha": resolved_sha,
            "short_sha": resolved_sha[:7],
            "html_url": commit_data.get("html_url") or f"https://github.com/{owner}/{repo}/commit/{resolved_sha}",
            "message": commit_obj.get("message") or "",
            "author_name": author_meta.get("name"),
            "author_email": author_meta.get("email"),
            "author_login": author_user.get("login"),
            "authored_at": author_meta.get("date"),
            "committer_name": committer_meta.get("name"),
            "committed_at": committer_meta.get("date"),
            "verified_signature": verification_meta.get("verified"),
            "parent_shas": [
                p.get("sha")
                for p in (commit_data.get("parents") or [])
                if isinstance(p, dict) and p.get("sha")
            ],
        },
        "stats": {
            "additions": int(stats_raw.get("additions") or 0),
            "deletions": int(stats_raw.get("deletions") or 0),
            "total": int(stats_raw.get("total") or 0),
            "files_changed": len(files_raw),
        },
        "files": files_list,
    }
    return True, "VERIFIED", "Commit verified on GitHub (read-only factual inspection).", details


def verify_daily_update_commit(
    db: Session,
    daily_update: DailyUpdate,
    refresh: bool = False,
) -> dict[str, Any]:
    if not daily_update.github_commit_url:
        raise ValueError("This daily update does not have a GitHub commit URL.")

    owner, repo, sha = parse_github_commit_url(daily_update.github_commit_url)

    existing = (
        db.query(GitHubCommitVerification)
        .filter(GitHubCommitVerification.daily_update_id == daily_update.id)
        .first()
    )
    if (
        existing is not None
        and not refresh
        and existing.commit_url == daily_update.github_commit_url
        and existing.status == "VERIFIED"
    ):
        payload = dict(existing.details_json or {})
        return {
            "daily_update_id": daily_update.id,
            "commit_url": existing.commit_url,
            "verified": existing.verified,
            "status": existing.status,
            "message": payload.get("message") or "Commit verified on GitHub (cached read-only inspection).",
            "repository": payload.get("repository"),
            "commit": payload.get("commit"),
            "stats": payload.get("stats"),
            "files": payload.get("files", []),
            "checked_at": existing.checked_at,
        }

    verified, status_code, message, details = _fetch_from_github(owner, repo, sha)
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    stored_details = {**details, "message": message}

    if existing is None:
        existing = GitHubCommitVerification(
            daily_update_id=daily_update.id,
            commit_url=daily_update.github_commit_url,
            owner=owner,
            repo=repo,
            sha=sha,
            status=status_code,
            verified=verified,
            details_json=stored_details,
            checked_at=now,
        )
        db.add(existing)
    else:
        existing.commit_url = daily_update.github_commit_url
        existing.owner = owner
        existing.repo = repo
        existing.sha = sha
        existing.status = status_code
        existing.verified = verified
        existing.details_json = stored_details
        existing.checked_at = now

    db.commit()
    db.refresh(existing)
    return {
        "daily_update_id": daily_update.id,
        "commit_url": existing.commit_url,
        "verified": existing.verified,
        "status": existing.status,
        "message": message,
        "repository": details.get("repository"),
        "commit": details.get("commit"),
        "stats": details.get("stats"),
        "files": details.get("files", []),
        "checked_at": existing.checked_at,
    }
