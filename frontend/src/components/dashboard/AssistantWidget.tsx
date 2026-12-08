import React, { FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { IconBot, IconMessageSquareText, IconMinus, IconPlus, IconSend, IconX } from '../../icons';
import { useAuth } from '../../context/AuthContext';
import { useProject } from '../../context/ProjectContext';
import { api } from '../../services/api';
import { formatIndianDateTime } from '../../utils/date';
import type {
  AssistantApprovalAction,
  AssistantConversationSummary,
  AssistantDraftResponse,
  AssistantProjectCreated,
  AssistantSource,
} from '../../types';

type Message = {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  sources?: AssistantSource[];
  approvalAction?: AssistantApprovalAction | null;
  approvalCompleted?: boolean;
};

const createWelcomeMessage = (): Message => ({
  id: 0,
  role: 'assistant',
  content: 'Hi! Ask me about your project documents or team. Managers can upload a brief to draft a project plan.',
});

export const AssistantWidget: React.FC = () => {
  const { user } = useAuth();
  const { projects, upsertProject, refreshProjects } = useProject();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([createWelcomeMessage()]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState('');
  const [error, setError] = useState('');
  const [projectScopeId, setProjectScopeId] = useState('');
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null);
  const [conversations, setConversations] = useState<AssistantConversationSummary[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [uploadProjectId, setUploadProjectId] = useState('');
  const [uploadedDocumentIds, setUploadedDocumentIds] = useState<number[]>([]);
  const [uploadLabel, setUploadLabel] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [draft, setDraft] = useState<AssistantDraftResponse | null>(null);
  const [createdProject, setCreatedProject] = useState<AssistantProjectCreated | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const nextId = useRef(1);

  const isManager = user?.role === 'MANAGER';
  const isCompanyAdmin = Boolean(
    user?.company_id && user.administered_company_ids?.includes(user.company_id),
  );
  const canUpload = isManager || isCompanyAdmin;
  const documentProjects = useMemo(
    () => projects.filter((project) => project.status !== 'ARCHIVED'),
    [projects],
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

  useEffect(() => {
    if (open) composerRef.current?.focus();
  }, [open]);

  useEffect(() => {
    let cancelled = false;
    setHistoryLoading(true);
    setConversations([]);
    setActiveConversationId(null);
    setMessages([createWelcomeMessage()]);
    setHistoryOpen(false);
    setMessage('');
    setError('');
    void api.getAssistantConversations(projectScopeId ? Number(projectScopeId) : undefined)
      .then((items) => {
        if (!cancelled) setConversations(items);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load chat history.');
        }
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectScopeId]);

  const submitMessage = async (text: string) => {
    const content = text.trim();
    if (!content || busy) return;
    const userMessageId = nextId.current++;
    setMessages((items) => [...items, { id: userMessageId, role: 'user', content }]);
    setMessage('');
    setBusy(true);
    setBusyLabel('Thinking through your question…');
    setError('');
    try {
      const response = await api.chatWithAssistant(
        content,
        projectScopeId ? Number(projectScopeId) : undefined,
        activeConversationId ?? undefined,
      );
      setMessages((items) => [
        ...items,
        {
          id: nextId.current++,
          role: 'assistant',
          content: response.answer,
          sources: response.sources,
          approvalAction: response.approval_action,
        },
      ]);
      setActiveConversationId(response.conversation_id);
      try {
        setConversations(await api.getAssistantConversations(
          projectScopeId ? Number(projectScopeId) : undefined,
        ));
      } catch {
        setError('Your message was saved, but chat history could not be refreshed.');
      }
    } catch (err) {
      setMessages((items) => items.filter((item) => item.id !== userMessageId));
      setMessage(content);
      setError(err instanceof Error ? err.message : 'Could not reach the assistant.');
    } finally {
      setBusy(false);
      setBusyLabel('');
    }
  };

  const sendMessage = (event: FormEvent) => {
    event.preventDefault();
    void submitMessage(message);
  };

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      formRef.current?.requestSubmit();
    }
  };

  const uploadDocument = async () => {
    const file = selectedFile;
    if (!file || busy) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('This file is larger than 2 MB. Choose a smaller document.');
      return;
    }
    setBusy(true);
    setBusyLabel('Reading your document…');
    setError('');
    try {
      const uploaded = await api.uploadAssistantDocument(
        file,
        uploadProjectId ? Number(uploadProjectId) : undefined,
      );
      setUploadedDocumentIds((items) => [...items, uploaded.document_id]);
      setUploadLabel(`${uploaded.filename} is ready for chat and project planning.`);
      setDraft(null);
      setCreatedProject(null);
      setSelectedFile(null);
      if (fileInput.current) fileInput.current.value = '';
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document upload failed.');
    } finally {
      setBusy(false);
      setBusyLabel('');
    }
  };

  const generatePlan = async () => {
    if (!uploadedDocumentIds.length || busy) return;
    setBusy(true);
    setBusyLabel('Building a project and task draft…');
    setError('');
    try {
      setDraft(await api.createAssistantProjectDraft(uploadedDocumentIds));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate a project plan.');
    } finally {
      setBusy(false);
      setBusyLabel('');
    }
  };

  const confirmPlan = async () => {
    if (!draft || busy) return;
    setBusy(true);
    setBusyLabel('Creating the reviewed project…');
    setError('');
    try {
      const created = await api.confirmAssistantProjectDraft(draft.draft_id);
      setCreatedProject(created);
      setDraft(null);
      setUploadedDocumentIds([]);
      setUploadLabel('');
      try {
        upsertProject(await api.getProject(created.project_id));
      } catch (projectLoadError) {
        console.error('Could not load the assistant-created project:', projectLoadError);
        await refreshProjects().catch((refreshError) => {
          console.error('Could not refresh projects after assistant creation:', refreshError);
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the project.');
    } finally {
      setBusy(false);
      setBusyLabel('');
    }
  };

  const approveMember = async (messageId: number, action: AssistantApprovalAction) => {
    if (busy) return;
    setBusy(true);
    setBusyLabel('Approving membership…');
    setError('');
    try {
      await api.decideCompanyMember(action.company_id, action.user_id, 'approve');
      setMessages((items) => items.map((item) =>
        item.id === messageId ? { ...item, approvalCompleted: true } : item,
      ));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not approve this request.');
    } finally {
      setBusy(false);
      setBusyLabel('');
    }
  };

  const startNewChat = () => {
    setActiveConversationId(null);
    setMessages([createWelcomeMessage()]);
    nextId.current = 1;
    setMessage('');
    setError('');
    setHistoryOpen(false);
    composerRef.current?.focus();
  };

  const openConversation = async (conversationId: number) => {
    if (busy) return;
    setBusy(true);
    setBusyLabel('Loading conversation…');
    setError('');
    try {
      const conversation = await api.getAssistantConversation(conversationId);
      setMessages(conversation.messages.length
        ? conversation.messages.map((item) => ({
            ...item,
          }))
        : [createWelcomeMessage()]);
      setActiveConversationId(conversation.id);
      nextId.current = Math.max(0, ...conversation.messages.map((item) => item.id)) + 1;
      setHistoryOpen(false);
      composerRef.current?.focus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open this conversation.');
    } finally {
      setBusy(false);
      setBusyLabel('');
    }
  };

  const suggestions = isManager
    ? [
        'Summarize the key requirements in my project documents.',
        'Which technologies and skills does this project need?',
        'What are the next tasks my team should focus on?',
      ]
    : isCompanyAdmin
      ? [
          'Are there any pending membership requests?',
          'Summarize the projects in my company.',
          'How can I approve a company membership request?',
        ]
      : [
          'What should I focus on in my project?',
          'Which project documents can help with my tasks?',
          'Summarize the requirements for my project.',
        ];

  return (
    <div className="fixed bottom-4 right-4 z-50 sm:bottom-5 sm:right-5">
      {open && (
        <section
          role="dialog"
          aria-modal="false"
          aria-label="WorkPilot AI assistant"
          onKeyDown={(event) => {
            if (event.key === 'Escape') setOpen(false);
          }}
          className="assistant-panel mb-3 flex h-[min(44rem,calc(100dvh-5.5rem))] w-[min(28rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-text)] shadow-[var(--shadow-popover)]"
        >
          <header className="shrink-0 border-b border-[var(--ui-border)] bg-[var(--ui-surface-raised)] px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-accent)]"
                  aria-hidden="true"
                >
                  <IconMessageSquareText className="h-4 w-4" strokeWidth={1.75} />
                </span>
                <div className="min-w-0">
                  <h2 className="assistant-panel-title text-sm font-medium text-[var(--ui-text)]">
                    WorkPilot AI
                  </h2>
                  <p className="mt-0.5 truncate text-xs text-[var(--ui-subtle)]">
                    {busy ? busyLabel : 'Grounded in your workspace'}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setHistoryOpen((value) => !value)}
                  aria-pressed={historyOpen}
                  aria-label={historyOpen ? 'Return to chat' : 'View chat history'}
                  title={historyOpen ? 'Return to chat' : 'View chat history'}
                  className="rounded-md px-2 py-1 text-xs font-medium text-[var(--ui-muted)] transition-colors hover:bg-[var(--ui-surface)] hover:text-[var(--ui-text)] disabled:opacity-50"
                >
                  {historyOpen ? 'Back to chat' : 'History'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={startNewChat}
                  title="Start a new chat"
                  aria-label="Start a new chat"
                  className="rounded-md px-2 py-1 text-xs font-medium text-[var(--ui-muted)] transition-colors hover:bg-[var(--ui-surface)] hover:text-[var(--ui-text)] disabled:opacity-50"
                >
                  New chat
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close assistant"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ui-subtle)] transition-colors hover:bg-[var(--ui-surface)] hover:text-[var(--ui-text)]"
                >
                  <IconX className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </div>
            </div>
            <label className="mt-2.5 flex items-center gap-2 text-xs text-[var(--ui-muted)]">
              <span className="shrink-0">Context</span>
              <select
                aria-label="Choose assistant project context"
                value={projectScopeId}
                onChange={(event) => setProjectScopeId(event.target.value)}
                disabled={busy}
                className="min-w-0 flex-1 rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-2.5 py-1.5 text-xs text-[var(--ui-text)] outline-none focus:border-[var(--ui-accent)]"
              >
                <option value="">All projects I can access</option>
                {documentProjects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
          </header>

          {historyOpen ? (
            <div className="flex-1 overflow-y-auto px-3 py-4" aria-label="Private chat history">
              <p className="mb-1 text-xs font-medium text-[var(--ui-text)]">Saved chats</p>
              <p className="mb-3 text-xs text-[var(--ui-subtle)]">
                Only you can see your conversations.
              </p>
              {historyLoading ? (
                <p className="py-4 text-center text-xs text-[var(--ui-subtle)]" role="status">
                  Loading history…
                </p>
              ) : conversations.length ? (
                <div className="space-y-2">
                  {conversations.map((conversation) => (
                    <button
                      key={conversation.id}
                      type="button"
                      disabled={busy}
                      onClick={() => void openConversation(conversation.id)}
                      className="block w-full rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-raised)] px-3 py-2.5 text-left transition-colors hover:border-[var(--ui-border-strong)] disabled:opacity-50"
                    >
                      <span className="block truncate text-xs font-medium text-[var(--ui-text)]">
                        {conversation.title}
                      </span>
                      <span className="mt-1 block font-mono text-[11px] text-[var(--ui-subtle)]">
                        {formatIndianDateTime(conversation.updated_at)}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="rounded-lg border border-[var(--ui-border)] px-3 py-4 text-center text-xs text-[var(--ui-subtle)]">
                  {projectScopeId ? 'No saved chats for this project yet.' : 'No saved chats yet.'}
                </p>
              )}
            </div>
          ) : (
            <div
              className="flex-1 space-y-3 overflow-y-auto px-3 py-4"
              aria-live="polite"
              aria-relevant="additions text"
            >
              {messages.map((item) => (
                <article
                  key={item.id}
                  className={`flex gap-2 ${item.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {item.role === 'assistant' && (
                    <span
                      aria-hidden="true"
                      className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface-raised)] text-[var(--ui-accent)]"
                    >
                      <IconMessageSquareText className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </span>
                  )}
                  <div
                    className={`max-w-[85%] rounded-xl px-3 py-2.5 text-xs leading-5 ${
                      item.role === 'user'
                        ? 'assistant-message-user bg-[var(--ui-accent-soft)] text-[var(--ui-text)] border border-[var(--ui-accent-border)]'
                        : 'border border-[var(--ui-border)] bg-[var(--ui-surface-raised)] text-[var(--ui-text)]'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{item.content}</p>
                    {item.sources?.length ? (
                      <div className="mt-2 border-t border-[var(--ui-border)] pt-2">
                        <p className="mb-1 text-[11px] font-medium text-[var(--ui-subtle)]">
                          Sources
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {item.sources.map((source) => (
                            <span
                              key={source.document_id}
                              title={source.filename}
                              className="max-w-full truncate rounded border border-[var(--ui-border)] bg-[var(--ui-surface)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--ui-muted)]"
                            >
                              {source.filename}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}
                    {item.approvalAction && (
                      <div className="mt-2 rounded-lg border border-[var(--ui-warning-border)] bg-[var(--ui-warning-bg)] p-2.5">
                        <p className="text-xs text-[var(--ui-text)]">
                          Approve {item.approvalAction.full_name} ({item.approvalAction.email})?
                        </p>
                        <button
                          type="button"
                          disabled={busy || item.approvalCompleted}
                          onClick={() => void approveMember(item.id, item.approvalAction!)}
                          className="mt-2 rounded-md border border-[var(--ui-success-border)] bg-[var(--ui-success-bg)] px-2.5 py-1 text-xs font-medium text-[var(--ui-success)] disabled:opacity-50"
                        >
                          {item.approvalCompleted ? 'Request approved' : 'Confirm approval'}
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              ))}
              {messages.length === 1 && !busy && (
                <div className="pt-2">
                  <p className="mb-2 px-1 text-xs font-medium text-[var(--ui-subtle)]">
                    Try asking
                  </p>
                  <div className="space-y-1.5">
                    {suggestions.map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => void submitMessage(suggestion)}
                        className="block w-full rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-raised)] px-3 py-2 text-left text-xs leading-5 text-[var(--ui-text)] transition-colors hover:border-[var(--ui-border-strong)]"
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {busy && (
                <p className="text-center text-xs text-[var(--ui-subtle)]" role="status">
                  {busyLabel}
                </p>
              )}
              <div ref={messagesEndRef} />
            </div>
          )}

          {canUpload && (
            <div className="shrink-0 border-t border-[var(--ui-border)]">
              <button
                type="button"
                aria-expanded={toolsOpen}
                onClick={() => setToolsOpen((value) => !value)}
                className="flex w-full items-center justify-between px-4 py-2.5 text-left transition-colors hover:bg-[var(--ui-surface-raised)]"
              >
                <span>
                  <span className="block text-xs font-medium text-[var(--ui-text)]">
                    Documents & project planning
                  </span>
                  <span className="mt-0.5 block text-[11px] text-[var(--ui-subtle)]">
                    {uploadedDocumentIds.length
                      ? `${uploadedDocumentIds.length} document${uploadedDocumentIds.length === 1 ? '' : 's'} ready`
                      : 'Upload a project brief or reference'}
                  </span>
                </span>
                <span aria-hidden="true" className="text-[var(--ui-accent)]">
                  {toolsOpen ? (
                    <IconMinus className="h-4 w-4" strokeWidth={1.75} />
                  ) : (
                    <IconPlus className="h-4 w-4" strokeWidth={1.75} />
                  )}
                </span>
              </button>
              {toolsOpen && (
                <div className="space-y-2.5 border-t border-[var(--ui-border)] bg-[var(--ui-surface-raised)] px-3 py-3">
                  <div className="flex gap-2">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-2.5 py-2 text-xs text-[var(--ui-muted)] hover:border-[var(--ui-accent)]">
                      <span className="min-w-0 truncate">
                        {selectedFile?.name ?? 'Choose PDF, DOCX, TXT, or MD'}
                      </span>
                      <input
                        ref={fileInput}
                        type="file"
                        accept=".pdf,.docx,.txt,.md"
                        aria-label="Choose a project document"
                        onChange={(event) => {
                          setSelectedFile(event.target.files?.[0] ?? null);
                          setError('');
                        }}
                        className="sr-only"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={busy || !selectedFile}
                      onClick={() => void uploadDocument()}
                      className="ui-btn-primary h-9 px-3 text-xs disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {busy && busyLabel.startsWith('Reading') ? 'Reading…' : 'Upload'}
                    </button>
                  </div>
                  <p className="text-[11px] text-[var(--ui-subtle)]">
                    Maximum 2 MB. Private drafts are visible only to you and your Company Admin.
                  </p>
                  <label className="block text-xs text-[var(--ui-muted)]">
                    Share with a project (optional)
                    <select
                      aria-label="Associate uploaded document with project"
                      value={uploadProjectId}
                      onChange={(event) => setUploadProjectId(event.target.value)}
                      className="mt-1 w-full rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-2.5 py-2 text-xs text-[var(--ui-text)]"
                    >
                      <option value="">Keep as a private draft</option>
                      {documentProjects.map((project) => (
                        <option key={project.id} value={project.id}>
                          {project.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {uploadLabel && (
                    <p role="status" className="text-xs text-[var(--ui-success)]">
                      {uploadLabel}
                    </p>
                  )}
                  {isManager && uploadedDocumentIds.length > 0 && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void generatePlan()}
                      className="ui-btn-secondary h-9 w-full px-3 text-xs disabled:opacity-50"
                    >
                      {busy && busyLabel.startsWith('Building')
                        ? 'Drafting…'
                        : 'Draft project and tasks'}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {draft && (
            <div className="max-h-64 shrink-0 space-y-2 overflow-y-auto border-t border-[var(--ui-border)] bg-[var(--ui-accent-soft)] p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-[11px] font-medium text-[var(--ui-accent)]">
                    Review before creating
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-[var(--ui-text)]">
                    {draft.plan.name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDraft(null)}
                  aria-label="Discard project draft"
                  className="rounded-md p-1 text-[var(--ui-muted)] hover:bg-[var(--ui-surface)]"
                >
                  <IconX className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
              <p className="text-xs leading-4 text-[var(--ui-muted)]">{draft.plan.description}</p>
              <p className="text-xs text-[var(--ui-text)]">
                Project members:{' '}
                {draft.plan.members
                  .map((member) => `${member.member_name ?? `Member ${member.user_id}`} (${member.role_in_project})`)
                  .join(', ')}
              </p>
              <ul className="space-y-1 text-xs text-[var(--ui-muted)]">
                {draft.plan.tasks.slice(0, 5).map((task, index) => (
                  <li key={`${task.title}-${index}`}>
                    {task.title} · {task.priority} · {task.estimated_hours}h
                    {task.assignee_name ? ` · ${task.assignee_name}` : ' · unassigned'}
                  </li>
                ))}
                {draft.plan.tasks.length > 5 && (
                  <li>and {draft.plan.tasks.length - 5} more…</li>
                )}
              </ul>
              <p className="font-mono text-[11px] text-[var(--ui-subtle)]">
                Dates: {draft.plan.start_date} – {draft.plan.target_end_date}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void confirmPlan()}
                  className="ui-btn-primary h-8 flex-1 px-3 text-xs disabled:opacity-50"
                >
                  {busy && busyLabel.startsWith('Creating') ? 'Creating…' : 'Confirm and create'}
                </button>
              </div>
            </div>
          )}
          {createdProject && (
            <p className="border-t border-[var(--ui-success-border)] bg-[var(--ui-success-bg)] px-3 py-2 text-xs text-[var(--ui-success)]">
              Created{' '}
              <a href="/manager/projects" className="font-medium underline underline-offset-2">
                {createdProject.project_name}
              </a>{' '}
              with {createdProject.task_count} tasks.
            </p>
          )}

          {error && (
            <div
              role="alert"
              className="flex shrink-0 items-start justify-between gap-3 border-t border-[var(--ui-danger-border)] bg-[var(--ui-danger-bg)] px-3 py-2 text-xs leading-4 text-[var(--ui-danger)]"
            >
              <span>{error}</span>
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={() => setError('')}
                className="shrink-0"
              >
                <IconX className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>
          )}
          <form
            ref={formRef}
            onSubmit={sendMessage}
            className="flex shrink-0 items-end gap-2 border-t border-[var(--ui-border)] bg-[var(--ui-surface)] p-3"
          >
            <textarea
              ref={composerRef}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              onKeyDown={handleComposerKeyDown}
              placeholder="Ask about a project, task, or document…"
              maxLength={4000}
              aria-label="Message the AI assistant"
              rows={1}
              className="ui-input max-h-24 min-h-10 min-w-0 flex-1 resize-none px-3 py-2.5 text-xs leading-5"
            />
            <button
              type="submit"
              disabled={busy || !message.trim()}
              aria-label="Send message"
              className="ui-btn-primary h-10 shrink-0 px-3 text-xs disabled:cursor-not-allowed disabled:opacity-40"
            >
              <IconSend className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Send</span>
            </button>
          </form>
          <p className="shrink-0 bg-[var(--ui-surface)] pb-2 text-center text-[11px] text-[var(--ui-subtle)]">
            Enter to send · Shift + Enter for a new line
          </p>
        </section>
      )}
      <button
        type="button"
        aria-label={open ? 'Close AI assistant' : 'Open AI assistant'}
        title={open ? 'Close assistant' : 'Open assistant'}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="assistant-bot-trigger ml-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--ui-border-strong)] bg-[var(--ui-accent-strong)] text-white shadow-[var(--shadow-popover)] transition-colors hover:bg-[var(--ui-accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ui-accent)]"
      >
        {open ? (
          <IconX className="h-5 w-5" strokeWidth={1.75} />
        ) : (
          <IconBot className="h-5 w-5" strokeWidth={1.75} />
        )}
      </button>
    </div>
  );
};

export default AssistantWidget;
