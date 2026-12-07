
import {
  User,
  Project,
  Task,
  WorkLog,
  DailyUpdate,
  AgendaDrift,
  LeaveRequest,
  LeaveReviewRecommendation,
  RiskAnalysis,
  RiskHistoryItem,
  RiskConfig,
  RiskFactorKey,
  RiskSuggestion,
  ExtractedSignal,
  RecoveryProposal,
  ProposalDecision,
  AuditEvent,
  Notification,
  TeamMemberAvailability,
  UserSimple,
  Company,
  CompanySummary,
  AdministeredCompany,
  CompanyInvitation,
  CompanyInvitationCreated,
  InvitationPreview,
  CompanyAdminTransfer,
  CompanyAuditEvent,
  CompanyAnalytics,
  CompanyMember,
  FocusGuardianContext,
  ProjectAnalytics,
  PortfolioHealth,
  RecoveryPlannerStatus,
  AssistantChatResponse,
  AssistantConversationDetail,
  AssistantConversationSummary,
  AssistantDraftResponse,
  AssistantProjectCreated,
  CompanyAdditionRequest,
  CompanyRequestManagerOption,
  GitHubCommitVerification,
  NotificationPreferences,
} from '../types';
import { resolveApiBaseUrl } from '../config/runtime';

const getApiBase = () => resolveApiBaseUrl();

/** Fired on `window` when the server rejects the stored session (401). */
export const SESSION_EXPIRED_EVENT = 'workpilot:session-expired';

/** Error thrown for non-2xx responses; keeps the HTTP status and any
 * structured `detail` the backend returned (e.g. 409 conflict lists). */
export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(message: string, status: number, detail: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

export interface ExportParams {
  project_id?: number;
  task_id?: number;
  user_id?: number;
  /** YYYY-MM-DD */
  date_from?: string;
  /** YYYY-MM-DD */
  date_to?: string;
}

class ApiService {
  private readonly inFlightGetRequests = new Map<string, Promise<unknown>>();

  private getAuthHeader(): Record<string, string> {
    const token = localStorage.getItem('workpilot_token');

    return token
      ? { Authorization: `Bearer ${token}` }
      : {};
  }

  // --- Common API Request Handler ---
  private request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    const method = (options.method ?? 'GET').toUpperCase();
    if (method !== 'GET' || options.signal || options.headers) {
      return this.performRequest<T>(endpoint, options);
    }

    const key = `${getApiBase()}\n${localStorage.getItem('workpilot_token') ?? ''}\n${endpoint}`;
    const existing = this.inFlightGetRequests.get(key);
    if (existing) return existing as Promise<T>;

    let request: Promise<T>;
    request = this.performRequest<T>(endpoint, options).finally(() => {
      if (this.inFlightGetRequests.get(key) === request) {
        this.inFlightGetRequests.delete(key);
      }
    });
    this.inFlightGetRequests.set(key, request);
    return request;
  }

  private async performRequest<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    const isFormData = options.body instanceof FormData;
    const headers = {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...this.getAuthHeader(),
      ...(options.headers || {}),
    };

    const res = await fetch(`${getApiBase()}${endpoint}`, {
      ...options,
      headers,
      cache: 'no-store',
    });

    // Handle unauthorized requests.
    if (res.status === 401) {
      if (
        endpoint !== '/auth/login' &&
        endpoint !== '/auth/signup' &&
        endpoint !== '/auth/signup/send-otp'
      ) {
        const hadSession = localStorage.getItem('workpilot_token') !== null;
        localStorage.removeItem('workpilot_token');
        localStorage.removeItem('workpilot_user');
        // Let the app sign out and show the login page instead of leaving a
        // half-working screen behind.
        if (hadSession) {
          window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
        }
      }
    }

    // Handle unsuccessful responses.
    if (!res.ok) {
      let errorMsg = 'An error occurred';
      let detail: unknown = null;

      try {
        const errorData = await res.json();
        detail = errorData.detail ?? null;

        if (typeof errorData.detail === 'string') {
          errorMsg = errorData.detail;
        } else if (
          errorData.detail &&
          typeof errorData.detail === 'object' &&
          typeof errorData.detail.message === 'string'
        ) {
          errorMsg = errorData.detail.message;
        } else if (Array.isArray(errorData.detail)) {
          errorMsg = errorData.detail
            .map((item: { msg?: string }) =>
              item?.msg?.replace(/^Value error, /, ''),
            )
            .filter(Boolean)
            .join('; ') || errorMsg;
        } else if (typeof errorData.message === 'string') {
          errorMsg = errorData.message;
        }
      } catch {
        errorMsg = res.statusText || errorMsg;
      }

      throw new ApiError(errorMsg, res.status, detail);
    }

    // HTTP 204 has no response body.
    if (res.status === 204) {
      return undefined as T;
    }

    // Safely read the response body.
    const responseText = await res.text();

    if (!responseText.trim()) {
      return undefined as T;
    }

    try {
      return JSON.parse(responseText) as T;
    } catch {
      throw new Error(
        'The server returned an invalid response.'
      );
    }
  }

  // --- File downloads ---
  /** GET a file with the session token and save it in the browser. A plain
   * link cannot send the Authorization header, so the response is fetched
   * and saved from memory. */
  private async downloadFile(
    endpoint: string,
    fallbackName: string
  ): Promise<void> {
    const res = await fetch(`${getApiBase()}${endpoint}`, {
      headers: this.getAuthHeader(),
      cache: 'no-store',
    });

    if (!res.ok) {
      let message = 'Download failed. Please try again.';
      try {
        const data = await res.json();
        if (typeof data.detail === 'string') message = data.detail;
      } catch {
        // Non-JSON error body: keep the generic message.
      }
      if (res.status === 401) {
        localStorage.removeItem('workpilot_token');
        localStorage.removeItem('workpilot_user');
        window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
      }
      throw new ApiError(message, res.status, null);
    }

    const disposition = res.headers.get('Content-Disposition') ?? '';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    const filename = match?.[1] ?? fallbackName;

    const url = URL.createObjectURL(await res.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private exportQuery(params?: ExportParams): string {
    const search = new URLSearchParams();
    if (params?.project_id != null) search.append('project_id', params.project_id.toString());
    if (params?.task_id != null) search.append('task_id', params.task_id.toString());
    if (params?.user_id != null) search.append('user_id', params.user_id.toString());
    if (params?.date_from) search.append('date_from', params.date_from);
    if (params?.date_to) search.append('date_to', params.date_to);
    const query = search.toString();
    return query ? `?${query}` : '';
  }

  /** Excel file of the work logs the user can see (same rules as the list). */
  async downloadWorkLogs(params?: ExportParams): Promise<void> {
    return this.downloadFile(
      `/work-logs/export${this.exportQuery(params)}`,
      'workpilot-work-logs.xlsx'
    );
  }

  /** Excel file of the daily updates the user can see (same rules as the list). */
  async downloadDailyUpdates(params?: ExportParams): Promise<void> {
    return this.downloadFile(
      `/daily-updates/export${this.exportQuery(params)}`,
      'workpilot-daily-updates.xlsx'
    );
  }

  // --- Authentication ---
  async login(
    email: string,
    password: string
  ): Promise<{ access_token: string; user: User }> {
    return this.request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  }

  async sendSignupOtp(
    email: string,
    role: 'ADMIN' | 'EMPLOYEE' | 'MANAGER',
    companyDetails?: {
      company_name?: string;
      company_code?: string;
      invitation_token?: string;
      designation?: string;
      also_manager?: boolean;
    }
  ): Promise<{ message: string }> {
    return this.request('/auth/signup/send-otp', {
      method: 'POST',
      body: JSON.stringify({
        email,
        role,
        ...companyDetails,
      }),
    });
  }

  async getTechStackOptions(): Promise<string[]> {
    const response = await this.request<{ options: string[] }>('/auth/tech-stack-options');
    return response.options;
  }

  async signup(data: {
    full_name: string;
    email: string;
    skills: string[];
    phone_number?: string;
    password: string;
    role: 'ADMIN' | 'EMPLOYEE' | 'MANAGER';
    also_manager?: boolean;
    otp_code: string;
    company_name?: string;
    company_code?: string;
    invitation_token?: string;
    designation?: string;
  }): Promise<{ access_token: string; user: User }> {
    return this.request('/auth/signup', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getMe(): Promise<User> {
    return this.request('/auth/me');
  }

  async updateMySkills(skills: string[]): Promise<User> {
    return this.request('/auth/me/skills', {
      method: 'PATCH',
      body: JSON.stringify({ skills }),
    });
  }

  async chatWithAssistant(
    message: string,
    projectId?: number,
    conversationId?: number,
  ): Promise<AssistantChatResponse> {
    return this.request('/assistant/chat', {
      method: 'POST',
      body: JSON.stringify({
        message,
        project_id: projectId,
        conversation_id: conversationId,
      }),
    });
  }

  async getAssistantConversations(projectId?: number): Promise<AssistantConversationSummary[]> {
    const query = projectId ? `?project_id=${projectId}` : '';
    return this.request(`/assistant/conversations${query}`);
  }

  async getAssistantConversation(conversationId: number): Promise<AssistantConversationDetail> {
    return this.request(`/assistant/conversations/${conversationId}`);
  }

  async uploadAssistantDocument(
    file: File,
    projectId?: number,
  ): Promise<{ document_id: number; filename: string; project_id?: number | null; character_count: number }> {
    const formData = new FormData();
    formData.append('file', file);
    const query = projectId ? `?project_id=${projectId}` : '';
    return this.request(`/assistant/documents${query}`, {
      method: 'POST',
      body: formData,
    });
  }

  async createAssistantProjectDraft(documentIds: number[]): Promise<AssistantDraftResponse> {
    return this.request('/assistant/project-drafts', {
      method: 'POST',
      body: JSON.stringify(documentIds),
    });
  }

  async confirmAssistantProjectDraft(draftId: number): Promise<AssistantProjectCreated> {
    return this.request('/assistant/project-drafts/confirm', {
      method: 'POST',
      body: JSON.stringify({ draft_id: draftId }),
    });
  }

  async previewInvitation(token: string): Promise<InvitationPreview> {
    return this.request('/auth/invitations/preview', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
  }

  // --- Companies ---
  /** Summary of the caller's own company (no join code / member list). */
  async getMyCompany(): Promise<CompanySummary> {
    return this.request('/companies/me');
  }

  // --- Company Portal (designated Company Admin only; enforced server-side) ---
  async getAdministeredCompanies(): Promise<AdministeredCompany[]> {
    return this.request('/companies/administered');
  }

  async getCompanyPortal(companyId: number): Promise<Company> {
    return this.request(`/companies/${companyId}/portal`);
  }

  async rotateCompanyJoinCode(companyId: number): Promise<Company> {
    return this.request(`/companies/${companyId}/join-code/rotate`, {
      method: 'POST',
    });
  }

  async decideCompanyMember(
    companyId: number,
    userId: number,
    decision: 'approve' | 'reject',
    notes?: string
  ): Promise<CompanyMember> {
    return this.request(`/companies/${companyId}/members/${userId}/${decision}`, {
      method: 'POST',
      body: JSON.stringify(notes ? { notes } : {}),
    });
  }

  /** Job title only; grants nothing. Empty string clears it. */
  async updateMemberDesignation(
    companyId: number,
    userId: number,
    designation: string
  ): Promise<CompanyMember> {
    return this.request(`/companies/${companyId}/members/${userId}/designation`, {
      method: 'PATCH',
      body: JSON.stringify({ designation }),
    });
  }

  /** Project permissions. 'ADMIN' = administration-only (own account only). */
  async updateMemberRole(
    companyId: number,
    userId: number,
    role: 'MANAGER' | 'EMPLOYEE' | 'ADMIN'
  ): Promise<CompanyMember> {
    return this.request(`/companies/${companyId}/members/${userId}/role`, {
      method: 'PUT',
      body: JSON.stringify({ role }),
    });
  }

  async setMemberActive(
    companyId: number,
    userId: number,
    active: boolean,
    notes?: string
  ): Promise<CompanyMember> {
    return this.request(
      `/companies/${companyId}/members/${userId}/${active ? 'reactivate' : 'deactivate'}`,
      {
        method: 'POST',
        body: JSON.stringify(notes ? { notes } : {}),
      }
    );
  }

  async listCompanyInvitations(companyId: number): Promise<CompanyInvitation[]> {
    return this.request(`/companies/${companyId}/invitations`);
  }

  async createCompanyInvitation(
    companyId: number,
    email: string,
    intendedRole: 'MANAGER' | 'EMPLOYEE'
  ): Promise<CompanyInvitationCreated> {
    return this.request(`/companies/${companyId}/invitations`, {
      method: 'POST',
      body: JSON.stringify({ email, intended_role: intendedRole }),
    });
  }

  async revokeCompanyInvitation(
    companyId: number,
    invitationId: number
  ): Promise<CompanyInvitation> {
    return this.request(`/companies/${companyId}/invitations/${invitationId}/revoke`, {
      method: 'POST',
    });
  }

  async getCompanyAnalytics(companyId: number): Promise<CompanyAnalytics> {
    return this.request(`/companies/${companyId}/analytics`);
  }

  async getCompanyAuditEvents(companyId: number): Promise<CompanyAuditEvent[]> {
    return this.request(`/companies/${companyId}/audit-events`);
  }

  async listCompanyTransfers(companyId: number): Promise<CompanyAdminTransfer[]> {
    return this.request(`/companies/${companyId}/admin-transfers`);
  }

  async requestCompanyTransfer(
    companyId: number,
    toUserId: number,
    password: string
  ): Promise<CompanyAdminTransfer> {
    return this.request(`/companies/${companyId}/admin-transfers`, {
      method: 'POST',
      body: JSON.stringify({ to_user_id: toUserId, password }),
    });
  }

  async getIncomingCompanyTransfers(): Promise<CompanyAdminTransfer[]> {
    return this.request('/companies/admin-transfers/incoming');
  }

  async acceptCompanyTransfer(
    transferId: number,
    password: string
  ): Promise<CompanyAdminTransfer> {
    return this.request(`/companies/admin-transfers/${transferId}/accept`, {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  }

  async declineCompanyTransfer(transferId: number): Promise<CompanyAdminTransfer> {
    return this.request(`/companies/admin-transfers/${transferId}/decline`, {
      method: 'POST',
    });
  }

  async cancelCompanyTransfer(transferId: number): Promise<CompanyAdminTransfer> {
    return this.request(`/companies/admin-transfers/${transferId}/cancel`, {
      method: 'POST',
    });
  }

  // --- Projects ---
  async getProjects(): Promise<Project[]> {
    return this.request('/projects');
  }

  async getProject(id: number): Promise<Project> {
    return this.request(`/projects/${id}`);
  }

  async createProject(
    data: Partial<Project>
  ): Promise<Project> {
    return this.request('/projects', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateProject(
    id: number,
    data: Partial<Project>
  ): Promise<Project> {
    return this.request(`/projects/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteProject(id: number): Promise<void> {
    await this.request<unknown>(`/projects/${id}`, {
      method: 'DELETE',
    });
  }

  async addProjectMember(
    projectId: number,
    userId: number,
    roleInProject: string
  ): Promise<any> {
    return this.request(
      `/projects/${projectId}/members`,
      {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          role_in_project: roleInProject,
        }),
      }
    );
  }

  async removeProjectMember(
    projectId: number,
    userId: number
  ): Promise<any> {
    return this.request(
      `/projects/${projectId}/members/${userId}`,
      {
        method: 'DELETE',
      }
    );
  }

  async getAllUsers(): Promise<UserSimple[]> {
    return this.request('/projects/users/all');
  }

  // --- Tasks ---
  async getTasks(params?: {
    project_id?: number;
    assignee_id?: number;
    status_filter?: string;
    priority?: string;
  }): Promise<Task[]> {
    const searchParams = new URLSearchParams();

    if (params?.project_id != null) {
      searchParams.append(
        'project_id',
        params.project_id.toString()
      );
    }

    if (params?.assignee_id != null) {
      searchParams.append(
        'assignee_id',
        params.assignee_id.toString()
      );
    }

    if (params?.status_filter) {
      searchParams.append(
        'status_filter',
        params.status_filter
      );
    }

    if (params?.priority) {
      searchParams.append('priority', params.priority);
    }

    const qs = searchParams.toString();

    return this.request(
      `/tasks${qs ? `?${qs}` : ''}`
    );
  }

  async createTask(
    data: Partial<Task> & {
      prerequisite_ids?: number[];
    }
  ): Promise<Task> {
    return this.request('/tasks', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateTask(
    id: number,
    data: Partial<Task>
  ): Promise<Task> {
    return this.request(`/tasks/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteTask(id: number): Promise<any> {
    return this.request(`/tasks/${id}`, {
      method: 'DELETE',
    });
  }

  async updateTaskProgress(
    id: number,
    progressPct: number,
    status?: string,
    notes?: string
  ): Promise<Task> {
    return this.request(`/tasks/${id}/progress`, {
      method: 'POST',
      body: JSON.stringify({
        progress_pct: progressPct,
        status,
        notes,
      }),
    });
  }

  // Report or clear a task blocker.
  async reportBlocker(
    id: number,
    isBlocked: boolean,
    blockerReason?: string | null
  ): Promise<Task> {
    return this.request(`/tasks/${id}/blocker`, {
      method: 'POST',
      body: JSON.stringify({
        is_blocked: isBlocked,
        blocker_reason: isBlocked
          ? blockerReason ?? null
          : null,
      }),
    });
  }

  // Manager resolves an employee-reported blocker.
  async resolveBlocker(id: number): Promise<Task> {
    return this.reportBlocker(id, false, null);
  }

  async addTaskDependency(
    taskId: number,
    prerequisiteTaskId: number
  ): Promise<any> {
    return this.request(
      `/tasks/${taskId}/dependencies`,
      {
        method: 'POST',
        body: JSON.stringify({
          prerequisite_task_id: prerequisiteTaskId,
        }),
      }
    );
  }

  async removeTaskDependency(
    taskId: number,
    prerequisiteTaskId: number
  ): Promise<any> {
    return this.request(
      `/tasks/${taskId}/dependencies/${prerequisiteTaskId}`,
      {
        method: 'DELETE',
      }
    );
  }

  // --- Work Logs & Daily Updates ---
  async getWorkLogs(params?: {
    task_id?: number;
    user_id?: number;
  }): Promise<WorkLog[]> {
    const searchParams = new URLSearchParams();

    if (params?.task_id != null) {
      searchParams.append(
        'task_id',
        params.task_id.toString()
      );
    }

    if (params?.user_id != null) {
      searchParams.append(
        'user_id',
        params.user_id.toString()
      );
    }

    const qs = searchParams.toString();

    return this.request(
      `/work-logs${qs ? `?${qs}` : ''}`
    );
  }

  async createWorkLog(
    taskId: number,
    hoursSpent: number,
    notes?: string,
    logDate?: string
  ): Promise<WorkLog> {
    return this.request('/work-logs', {
      method: 'POST',
      body: JSON.stringify({
        task_id: taskId,
        hours_spent: hoursSpent,
        notes,
        log_date: logDate,
      }),
    });
  }

  async getDailyUpdates(params?: {
    project_id?: number;
    task_id?: number;
    user_id?: number;
  }): Promise<DailyUpdate[]> {
    const searchParams = new URLSearchParams();

    if (params?.project_id != null) {
      searchParams.append(
        'project_id',
        params.project_id.toString()
      );
    }

    if (params?.task_id != null) {
      searchParams.append(
        'task_id',
        params.task_id.toString()
      );
    }

    if (params?.user_id != null) {
      searchParams.append(
        'user_id',
        params.user_id.toString()
      );
    }

    const qs = searchParams.toString();

    return this.request(
      `/daily-updates${qs ? `?${qs}` : ''}`
    );
  }

  async analyzeDailyUpdateProgress(data: {
    task_id: number;
    update_notes: string;
    manual_progress_pct?: number;
  }): Promise<{
    progress_pct: number;
    explanation: string;
    analysis_token: string;
    signals?: ExtractedSignal[];
    ai_available: boolean;
  }> {
    return this.request('/daily-updates/analyze-progress', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async submitDailyUpdate(data: {
    task_id: number;
    analysis_token: string;
    rejected_signal_indexes?: number[];
    is_blocked: boolean;
    blocker_notes?: string;
    update_notes?: string;
    github_commit_url?: string;
    date?: string;
  }): Promise<DailyUpdate> {
    return this.request('/daily-updates', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getMyAgendaDrift(): Promise<AgendaDrift[]> {
    return this.request('/agenda-drift/my-drift');
  }

  async getProjectAgendaDrift(projectId: number): Promise<AgendaDrift[]> {
    return this.request(`/agenda-drift/projects/${projectId}`);
  }

  async reviewAgendaDrift(
    driftId: number,
    decision: 'ACKNOWLEDGED' | 'DISMISSED',
    feedback?: string,
  ): Promise<AgendaDrift> {
    return this.request(`/agenda-drift/${driftId}/review`, {
      method: 'PATCH',
      body: JSON.stringify({ decision, feedback }),
    });
  }

  async clarifyAgendaDrift(
    driftId: number,
    clarification: string,
  ): Promise<AgendaDrift> {
    return this.request(`/agenda-drift/${driftId}/clarify`, {
      method: 'POST',
      body: JSON.stringify({ clarification }),
    });
  }

  // --- Leave Requests & Availability ---
  async getLeaveRequests(params?: {
    user_id?: number;
    status_filter?: string;
  }): Promise<LeaveRequest[]> {
    const searchParams = new URLSearchParams();

    if (params?.user_id != null) {
      searchParams.append(
        'user_id',
        params.user_id.toString()
      );
    }

    if (params?.status_filter) {
      searchParams.append(
        'status_filter',
        params.status_filter
      );
    }

    const qs = searchParams.toString();

    return this.request(
      `/leave-requests${qs ? `?${qs}` : ''}`
    );
  }

  async submitLeaveRequest(
    startDate: string,
    endDate: string,
    reason?: string
  ): Promise<LeaveRequest> {
    return this.request('/leave-requests', {
      method: 'POST',
      body: JSON.stringify({
        start_date: startDate,
        end_date: endDate,
        reason,
      }),
    });
  }

  async reviewLeaveRequest(
    leaveId: number,
    status: 'APPROVED' | 'REJECTED',
    decisionNotes?: string
  ): Promise<LeaveRequest> {
    return this.request(
      `/leave-requests/${leaveId}/review`,
      {
        method: 'PUT',
        body: JSON.stringify({
          status,
          decision_notes: decisionNotes,
        }),
      }
    );
  }

  async getLeaveReviewRecommendation(
    leaveId: number,
  ): Promise<LeaveReviewRecommendation> {
    return this.request(`/leave-requests/${leaveId}/recommendation`);
  }

  async getTeamAvailability(): Promise<TeamMemberAvailability[]> {
    return this.request('/team-availability');
  }

  // --- Risk Intelligence ---
  async getRiskAnalysis(
    projectId: number
  ): Promise<RiskAnalysis> {
    return this.request(
      `/projects/${projectId}/risk-analysis`
    );
  }

  async runRiskAnalysis(
    projectId: number
  ): Promise<RiskAnalysis> {
    return this.request(
      `/projects/${projectId}/risk-analysis/run`,
      {
        method: 'POST',
      }
    );
  }

  async getRiskHistory(
    projectId: number,
    limit = 30
  ): Promise<RiskHistoryItem[]> {
    return this.request(
      `/projects/${projectId}/risk-history?limit=${limit}`
    );
  }

  async getRiskConfig(projectId: number): Promise<RiskConfig> {
    return this.request(`/projects/${projectId}/risk-config`);
  }

  async saveRiskConfig(
    projectId: number,
    data: {
      weights: Record<RiskFactorKey, number>;
      thresholds?: { medium: number; high: number };
      notes?: string;
    }
  ): Promise<RiskConfig> {
    return this.request(`/projects/${projectId}/risk-config`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async getRiskSuggestions(
    projectId: number
  ): Promise<RiskSuggestion[]> {
    return this.request(
      `/projects/${projectId}/risk-suggestions`
    );
  }

  async reviewRiskSuggestion(
    suggestionId: number,
    decision: 'ACCEPT' | 'REJECT',
    notes?: string
  ): Promise<RiskSuggestion> {
    return this.request(`/risk-suggestions/${suggestionId}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision, notes }),
    });
  }

  // --- AI Recovery Proposals ---
  async getRecoveryProposals(
    projectId: number
  ): Promise<RecoveryProposal[]> {
    return this.request(
      `/projects/${projectId}/recovery-proposals`
    );
  }

  async getProjectFocusContexts(
    projectId: number
  ): Promise<FocusGuardianContext[]> {
    return this.request(
      `/focus-guardian/projects/${projectId}/contexts`
    );
  }

  async generateRecoveryProposal(
    projectId: number
  ): Promise<RecoveryProposal> {
    return this.request(
      `/projects/${projectId}/recovery-proposals/generate`,
      {
        method: 'POST',
      }
    );
  }

  async decideRecoveryProposal(
    proposalId: number,
    decision: 'APPROVED' | 'REJECTED' | 'DEFERRED',
    decisionNotes?: string
  ): Promise<ProposalDecision> {
    return this.request(
      `/recovery-proposals/${proposalId}/decide`,
      {
        method: 'POST',
        body: JSON.stringify({
          decision,
          decision_notes: decisionNotes,
        }),
      }
    );
  }

  async getRecoveryPlannerStatus(): Promise<RecoveryPlannerStatus> {
    return this.request('/recovery-planner/status');
  }

  // --- Analytics (computed from stored project data) ---
  async getProjectAnalytics(
    projectId: number
  ): Promise<ProjectAnalytics> {
    return this.request(`/analytics/projects/${projectId}`);
  }

  async getPortfolioHealth(): Promise<PortfolioHealth> {
    return this.request('/analytics/portfolio');
  }

  // --- Audit Trail ---
  async getAuditTrail(
    projectId: number
  ): Promise<AuditEvent[]> {
    return this.request(
      `/projects/${projectId}/audit-trail`
    );
  }

  // --- Notifications ---
  async getNotifications(): Promise<Notification[]> {
    return this.request('/notifications');
  }

  async markNotificationRead(
    id: number
  ): Promise<Notification> {
    return this.request(
      `/notifications/${id}/read`,
      {
        method: 'PUT',
      }
    );
  }

  async submitFocusContext(data: {
  task_id: number;
  reason: string;
  context: string;
}): Promise<{ id: number; message?: string }> {
  return this.request('/focus-guardian/context', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

  async markAllNotificationsRead(): Promise<any> {
    return this.request('/notifications/read-all', {
      method: 'PUT',
    });
  }

  async getNotificationPreferences(): Promise<NotificationPreferences> {
    return this.request('/notifications/preferences');
  }

  async updateNotificationPreferences(data: {
    push_enabled?: boolean;
    sms_enabled?: boolean;
    whatsapp_enabled?: boolean;
    sms_number?: string | null;
    whatsapp_number?: string | null;
  }): Promise<NotificationPreferences> {
    return this.request('/notifications/preferences', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async registerDeviceToken(data: {
    device_token: string;
    platform?: 'android' | 'web';
    device_name?: string;
  }): Promise<{ id: number; platform: string; device_name?: string; is_active: boolean }> {
    return this.request('/notifications/devices', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async deactivateDeviceToken(deviceToken: string): Promise<void> {
    await this.request(`/notifications/devices/${encodeURIComponent(deviceToken)}`, {
      method: 'DELETE',
    });
  }

  // --- Company Addition Requests ---
  async getCompanyRequestManagers(): Promise<CompanyRequestManagerOption[]> {
    return this.request('/company-requests/managers');
  }

  async createCompanyAdditionRequest(data: {
    company_name: string;
    industry?: string;
    company_website?: string;
    justification: string;
    requester_notes?: string;
    assigned_manager_id: number;
  }): Promise<CompanyAdditionRequest> {
    return this.request('/company-requests', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getCompanyAdditionRequests(): Promise<CompanyAdditionRequest[]> {
    return this.request('/company-requests');
  }

  async decideCompanyAdditionRequest(
    requestId: number,
    decision: 'APPROVE' | 'REJECT',
    reviewNotes?: string,
  ): Promise<CompanyAdditionRequest> {
    return this.request(`/company-requests/${requestId}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision, review_notes: reviewNotes }),
    });
  }

  // --- Read-Only GitHub Commit Verification ---
  async verifyDailyUpdateCommit(
    updateId: number,
    refresh = false,
  ): Promise<GitHubCommitVerification> {
    const query = refresh ? '?refresh=true' : '';
    return this.request(`/daily-updates/${updateId}/github-verification${query}`);
  }
}



export const api = new ApiService();
