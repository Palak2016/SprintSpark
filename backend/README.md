# Backend configuration

## Email OTP signup

Signup verification sends a six-digit, single-use code to the submitted email.
Codes expire after 10 minutes, allow up to five attempts, and can be resent
after 60 seconds. Phone numbers are optional and are not verified.

## Company workspaces

A manager can create a company during signup. The company workspace then
provides a join code from the manager portal. Employees and additional
managers must enter that code to join; signup checks that it identifies an
existing company. The Company Portal shows the company roster and can generate
a replacement join code; replacing it invalidates the previous code for new
signups. Users and projects are stored with a company foreign key,
and manager-facing project, team, leave, and work data is scoped to that
company.

Apply the company workspace migration using the same `alembic upgrade head`
command below. Existing manager company names are migrated into workspaces;
records without a known company remain unassigned until they are associated
with a company.

Daily progress updates can include an HTTPS GitHub commit link in the form
`https://github.com/{owner}/{repository}/commit/{sha}`. A link is optional for
work that does not involve a code commit. When provided, WorkPilot checks the
commit through GitHub's read-only API and shows the result in the employee
submission and manager project history. Without a token, GitHub limits
unauthenticated API requests; configure a fine-grained GitHub token with
read-only Contents access to the relevant repositories in `backend/.env`:

```dotenv
GITHUB_TOKEN=github_pat_your_token_here
```

Restart the backend after changing `.env`. Keep the token secret and never
commit it. If GitHub reports a rate limit before a token is configured, wait
for the unauthenticated quota to reset or configure the token and retry the
verification.

Configure SMTP in `backend/.env`. For Gmail, use an app password rather than
your regular account password:

```dotenv
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USERNAME=your-sender@gmail.com
SMTP_PASSWORD=your-google-app-password
SMTP_FROM_EMAIL=your-sender@gmail.com
SMTP_USE_SSL=false
SMTP_STARTTLS=true
```

For an SMTP provider using implicit SSL (usually port 465), set
`SMTP_USE_SSL=true` and `SMTP_STARTTLS=false`. Never commit real SMTP credentials.

Apply database migrations after checkout:

```powershell
alembic upgrade head
```

## AI assistant and project-document RAG

The dashboard's floating assistant uses keyword-ranked text chunks for retrieval
from documents within projects the signed-in user can access, then sends only
those excerpts with the current question to the configured LLM. Managers and Company Admins
can upload PDF, DOCX, TXT, or Markdown documents up to 2 MB. Unassigned
documents are visible to their uploader and the Company Admin; employees can
retrieve documents only from projects they belong to. PDF uploads require the
`pypdf` package installed from `requirements.txt`.

Managers can request a project/task draft from uploaded documents. The draft
is stored until the manager explicitly confirms it; confirmation revalidates
company membership and creates the project, team, and tasks together. New
accounts must select technologies from the server-provided tech-stack catalog;
members can update these selections in Profile & Preferences. Draft task
assignments are made only when a member's selected technologies cover every
listed task requirement. Only approved employees are eligible for task
assignment; managers remain project members but are not assigned tasks. When
multiple employees match a task, assignments are balanced among those employees.
The draft adds matched assignees to the team and leaves unmatched tasks
unassigned for the manager to review. Only designated
Company Admins can approve pending company membership requests, and
assistant-generated approval actions also require a separate confirmation in
the chat. Assistant questions and retrieved document excerpts, plus team names
and selected technologies used to draft a plan, are sent to the configured LLM
provider; configure a provider approved for your company's data.

Assistant conversations are saved privately for the signed-in user and scoped
to the selected project (or to the separate "All projects" context). Use the
History control to reopen a saved conversation; project history is not shared
with other project members. Apply the conversation-history migration with
`alembic upgrade head`.

Start the WorkPilot API from `backend` with `python run_server.py`; it listens
on `127.0.0.1:8002`. The frontend Vite server proxies `/api` to this port to
avoid stale or conflicting backend processes on port `8001`.

## AI recovery planner

`POST /api/v1/projects/{id}/recovery-proposals/generate` runs a LangGraph
workflow (`app/services/recovery_graph.py`):

```
context_collector -> risk_analyzer -> leave_impact -> schedule_analyzer
    -> recovery_planner -> output_validator -> approval_queue
```

| Step | What it does | Uses an LLM? |
| --- | --- | --- |
| risk_analyzer | Deterministic risk score; reuses the latest history row when nothing changed (`risk_service.py`) | No |
| schedule_analyzer | Remaining work, capacity, leave, projected completion (`recovery_scheduler.py`) | No |
| recovery_planner | Generates project-grounded recovery strategies from task details and recent updates | **Yes**, with validated rule-based fallback on provider errors |
| output_validator | Checks every action against project data, re-simulates each strategy, picks one (`recovery_validation.py`) | No |
| approval_queue | Saves the proposal as `PENDING_APPROVAL` with a `generation_trace` | No |

Nothing is applied until the project's manager approves. Approval re-checks
the proposal against current data and refuses (HTTP 409) if anything it
touches has changed.

Recovery can also propose moving a matching open task to an approved employee
with no other active project. Candidate selection checks explicit skill matches,
company-wide remaining work, approved leave, capacity through the project target,
and capacity during the task's own date window. Existing company tasks are
included in the proposed schedule simulation. If the manager approves a
reassignment to a non-member, the employee is added to the project as a
contributor and notified in the same transaction as the task change.

### Configure the model

Add your Gemini key to `backend/.env` (the existing settings are reused; no SDK is
needed):

```dotenv
GEMINI_API_KEY=...
LLM_PROVIDER=gemini
GEMINI_MODEL=gemini-3.6-flash
LLM_TIMEOUT_SECONDS=20

# Optional
OPENAI_API_KEY=...
OPENAI_MODEL=gpt-4o-mini
WAYJET_API_KEY=...
LLM_PROVIDER=openai       # gemini | openai | wayjet
```

Recovery proposals require a configured LLM. If a configured provider call
times out, is rate-limited, or returns a 5xx, WorkPilot tries other configured
providers in order, starting with `LLM_PROVIDER`. If all configured providers
fail, its deterministic rule-based planner can save a proposal only if its
actions pass the same project-data validation and schedule simulation as AI
suggestions. With no configured LLM, or if no fallback action passes
validation, the API returns an error. Project/task facts may be sent to each
configured provider during failover, so configure only providers approved for
that data. Risk scoring, schedule simulation, action validation, and manager
approval remain deterministic safeguards. A manager must approve a proposal
before any task changes are applied.

`GET /api/v1/recovery-planner/status` shows which provider and model will be
used (never the key). The model receives project and task descriptions,
recent daily updates, capacity and risk facts, and employee blocker notes; it
does not receive email addresses or leave reasons.

Daily task progress is estimated with the selected LLM provider. If estimation
is unavailable, the analyze endpoint keeps the task's current progress and
returns a token so the update can still be submitted; it also offers a manual
progress control. Applying a manual value returns a signed token, and that
value is saved only when the update is submitted. The response clearly marks
manual progress as not AI-estimated. Agenda analysis then requests
clarification instead of guessing.

Gemini requests retry once on HTTP 503 and then try `gemini-3.5-flash-lite` if
the configured Gemini model returns 503 or times out. This low-latency fallback
uses a shorter timeout to keep the progress workflow responsive.

Run `alembic upgrade head` after pulling: migration `e3f7a1c9b250` adds
`recovery_proposals.generation_trace` and `proposal_decisions.execution_report`.

## Agenda drift detection and smart recovery

Every employee daily update for a task assigned to that employee receives one
persisted agenda check. The check compares the report with the task description,
priority, deadline, dependencies, current status, recent updates, blockers,
other assigned tasks, and manager-approved scope changes. A unique constraint
on `daily_update_id` prevents duplicate analysis. Unassigned and manager-authored
updates do not create employee drift records.

The existing configured model (`GEMINI_API_KEY`, `OPENAI_API_KEY`, or
`WAYJET_API_KEY` with `LLM_PROVIDER`) supplies semantic relevance, explanation,
and concrete next steps. The backend applies the score thresholds and treats
blockers, manager-approved scope changes, stalled progress, and vague updates
separately. If no provider is configured or a model call fails, the result asks
for clarification instead of generating an unsupported drift flag.

Initial thresholds are configurable with `AGENDA_DRIFT_ALIGNED_THRESHOLD`
(default `80`) and `AGENDA_DRIFT_PARTIAL_THRESHOLD` (default `50`). They are
starting points, not employee-performance scores. `AGENDA_DRIFT_MIN_CONFIDENCE`
(default `60`) sets the minimum confidence for a drift classification and
manager notification. Scores and confidence are shown with the evidence.

Managers can review project records at `GET /api/v1/agenda-drift/projects/{id}`
and acknowledge or dismiss them with `PATCH /api/v1/agenda-drift/{id}/review`.
Employees can view their own results at `GET /api/v1/agenda-drift/my-drift` and
provide additional context through `POST /api/v1/agenda-drift/{id}/clarify`.
The shared Agenda Alignment dashboard exposes these workflows.

Potential drift also creates a pending, advisory `RecoveryProposal` for the
existing Recovery Plans workflow. Its action is explicitly non-mutating:
approving it records manager approval but never changes assignment, priority,
or deadlines. Managers continue to make any actual project changes through
the existing validated recovery approval process.

Apply the new persistent table with `alembic upgrade head` after pulling; the
agenda drift table is introduced by migration `2a7d61c4e903`.

## Project risk scoring (engine v2)

Risk is scored per project by a deterministic engine
(`app/services/risk_scoring.py`, pure functions, no database or AI). The same
project data, scoring config and date always give the same score, and every
history row stores `input_hash`, `config_version` and `as_of_date` to prove it.

The score (0-100) is the sum of five bounded factors, one per cause, so a fact
is never charged twice:

| Factor | Default weight | Measures |
| --- | --- | --- |
| schedule_variance | 30 | Started work behind its planned progress (hours-weighted). Past approved leave is not expected work; future leave is ignored here. |
| delivery_forecast | 30 | Whether remaining work fits each assignee's capacity before due dates and the target date. Prerequisites must finish before dependents start, and approved leave and recent focus reduce capacity. Covers overdue, velocity, overload, leave and target-date checks. Assumes blocked work resumes today. |
| blockers | 20 | The blockage itself: days blocked, urgency and dependents waiting. |
| dependencies | 10 | Plan errors only: a prerequisite due after the task that needs it. |
| update_freshness | 10 | Started work with no daily update for 2+ working days (leave days excluded). |

Levels: MEDIUM from 20, HIGH from 50, so one problem at full strength is
MEDIUM and two together are HIGH. Weights and thresholds are a versioned
config per project (`GET/PUT /api/v1/projects/{id}/risk-config`, managers
only; each save adds a version).

**Approved leave** only reduces capacity. It never makes anyone look behind,
and a leave conflict is reported only when leave is what makes work late.

**Daily updates.** The existing Gemini progress call also returns where the
effort went (planned work, unplanned project work, other work or rework) and
any blocker, dependency or new-scope mentions. `progress_estimator.validate_signals`
keeps only items that quote the update word for word and refer to real tasks
in the project. The employee sees them before submitting and can remove any.
Effort items feed the assignee's focus ratio over the last 7 days, which
reduces forecast capacity. Blocker, dependency and scope items wait for the
manager (`GET /projects/{id}/risk-suggestions`,
`POST /risk-suggestions/{id}/review`) and change nothing until accepted.

**Automatic recalculation** happens after daily updates, task create, edit,
delete and progress, blocker and dependency changes, leave decisions, accepted
suggestions, applied recovery plans and config changes. A new
`risk_analyses` row is stored only when the result changes, with
`score_delta` and a templated `change_explanation`. A project that becomes
HIGH notifies its manager. Recovery plans are never generated or applied
automatically.

**Daily job.** Risk also changes as deadlines get closer, so schedule this
once a day (for example 06:30 in `RISK_TIMEZONE`, default `Asia/Kolkata`):

```bash
python -m scripts.recalculate_risk
```

Run `alembic upgrade head` after pulling. Migration `a6e2c8f41d07` adds the
history columns, `tasks.blocked_since`, `risk_configs` and
`daily_update_signals`. Existing SQLite databases need it too, because
`create_all` does not add columns to existing tables.

## Roles, workspaces and the Admin console

One account per person, one password. Three separate things decide what it can do:

| Concept | Stored in | Grants |
|---|---|---|
| Account status | `users.approval_status`: `PENDING`, `APPROVED`, `REJECTED`, `DEACTIVATED` | Nothing unless `APPROVED` (checked on every request) |
| Project role | `users.role`: `MANAGER`, `EMPLOYEE`, or `ADMIN` (administration-only, no project workspace) | Manager or Employee workspace, inside the account's own company |
| Company Admin | ACTIVE row in `company_admins` (one per company) | Admin console and `/api/v1/companies/{id}/...` for that company only |
| Designation | `users.designation` | Nothing. A job title such as "HR Head" |

Workspaces follow from these (`/auth/me`, `/auth/login` and `/auth/signup`
return them as `workspaces`, most specific first):

| Account | `workspaces` | Lands on |
|---|---|---|
| Company Admin, role `ADMIN` | `["admin"]` | Admin console |
| Company Admin, role `MANAGER` | `["admin", "manager"]` | Admin console (switch to Manager in the sidebar) |
| Company Admin, role `EMPLOYEE` | `["admin", "employee"]` | Admin console |
| Manager | `["manager"]` | `/manager` |
| Employee | `["employee"]` | `/employee` |
| Pending, rejected or deactivated | `[]` | Status page |
| Approved, no admin grant, role `ADMIN` | `[]` | "No workspace available" page |

- `workspaces` is a routing hint only; every endpoint re-checks on the server.
- `users.role = "ADMIN"` never means company administration and never crosses
  companies: on its own it grants nothing.
- Managers see and manage only projects they lead (`projects.manager_id`) or are
  assigned to (`project_members`); Company Admins see all projects of their own
  company (see `app/core/tenancy.py`). Manager rights (creating projects,
  editing tasks, reviewing leave) need `role = MANAGER`.
- One account belongs to one company. A person can administer several companies
  (one `company_admins` grant each, checked per company in the URL), but
  belonging to several companies with different project roles needs separate
  accounts for now.

## Leave review recommendations

Managers can use `GET /api/v1/leave-requests/{id}/recommendation` from each
leave card to review the requester's unfinished assigned work, upcoming
high-priority deadlines, project teammates, and overlapping approved or pending
team leave. The result is advisory only and never changes the request status.
It does not use the leave reason or account for leave balances, public holidays,
or company-specific notice rules; the manager makes the final decision.

## Signup paths

`POST /api/v1/auth/signup/send-otp` then `POST /api/v1/auth/signup`, with
`role` choosing one of three paths (anything else is rejected with 422):

| Path | `role` | Required | Result |
|---|---|---|---|
| Create a company | `ADMIN` | `company_name`; optional `designation`, `also_manager` | New company and an ACTIVE `company_admins` grant for the creator, in one transaction. Role `ADMIN`, or `MANAGER` when `also_manager` is true |
| Manager | `MANAGER` | `designation` + `company_code` or `invitation_token` | Joins that company; `PENDING` with a code, `APPROVED` with an invitation |
| Employee | `EMPLOYEE` | `company_code` or `invitation_token` | Same as manager |

- Managers and employees can no longer create companies, and the Admin path
  cannot join an existing company, so admin rights over an existing company are
  only ever obtained through an accepted ownership transfer.
- Unknown fields (`is_admin`, `workspaces`, `approval_status`, ...) are rejected.
- Frontend: `/signup` (or `/signup?type=admin` to open "Create a company").

## Account lifecycle and member management

Company Admins manage members of their own company from Admin console → Members.
Every action is recorded in `company_audit_events` with the actor, the affected
user, the change and the time (shown under Activity).

| Endpoint | Does | Rules |
|---|---|---|
| `PATCH /companies/{id}/members/{user_id}/designation` | Set or clear the job title | Grants nothing; 2-255 characters |
| `PUT /companies/{id}/members/{user_id}/role` | Grant or revoke Manager access (`MANAGER` / `EMPLOYEE`) | `ADMIN` (administration-only) only for the Company Admin's own account; not for deactivated or rejected accounts |
| `POST /companies/{id}/members/{user_id}/deactivate` | Switch the account off (`DEACTIVATED`) | Not yourself; never a Company Admin (transfer the role first); only active accounts; cancels pending admin transfers to that person |
| `POST /companies/{id}/members/{user_id}/reactivate` | Switch it back on (`APPROVED`) | Only deactivated accounts |

- All four require the caller to be the active Company Admin of `{id}`, and the
  member must belong to `{id}` (404 otherwise), so IDs from another company
  cannot be managed.
- Deactivation deletes nothing (projects, tasks, logs and history stay). Tokens
  are stateless JWTs with no refresh tokens; every protected request re-reads
  the account, so existing and new sessions of a deactivated account get 403
  immediately. `/auth/me` still answers so the app can show the status page.

**Migration:** none needed. `users.role` and `users.approval_status` are plain
text columns, so `ADMIN` (administration-only) and `DEACTIVATED` are new values
only. No existing account used `ADMIN`; existing managers and employees keep
their access, and no one is promoted.

## Company administration (Admin console)

Each company has exactly one designated **Company Admin**, stored in
`company_admins` and enforced by a partial unique index. The platform roles
`MANAGER` and `ADMIN` do **not** grant company administration on their own;
every `/api/v1/companies/{company_id}/...` endpoint checks for an ACTIVE grant
for that specific company.

The Admin console (frontend `/admin/{companyId}/...`) has Overview, Members,
Approvals, Invitations, Analytics, Activity, Ownership and Settings. Old
`/company/...` links redirect there.

- Creating a company at signup ("Create a company" path) makes the verified
  creator its Company Admin (same transaction as the company) and sends them
  to the Admin console.
- Joining with a company code creates a `PENDING` account that the company's
  admin must approve. `PENDING`/`REJECTED` users can sign in but cannot use any
  business endpoint.
- Invitations are company-scoped, email-bound and role-bound, expire after 7 days,
  are stored only as HMAC hashes, and never grant admin rights.
- Ownership transfers need the current admin's password, the recipient's
  acceptance (with their password), and complete in a single transaction.
- Set `FRONTEND_BASE_URL` in `.env` so invitation links point at your frontend.

**Upgrading an existing database** (back up first; the migration only adds tables):

```bash
alembic upgrade head          # adds company_admins, company_admin_transfers,
                              # company_invitations, company_audit_events
```

Existing companies have **no** Company Admin after the upgrade; everything else
keeps working. Review and assign administrators explicitly:

```bash
python -m scripts.company_admins review                      # dry run
python -m scripts.company_admins review --assign 1=alice@acme.com
python -m scripts.company_admins apply  --assign 1=alice@acme.com   # asks for a typed confirmation
```

Rollback: `alembic downgrade f7a4c2d19b61` drops only the four new tables.

The Admin console and workspace changes need no further migration. The review
command also flags admin grants held by accounts that are not `APPROVED` (the
app ignores those grants) and admins who belong to another company.
