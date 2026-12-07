import React, { FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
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
    <div className="fixed bottom-3 right-3 z-50 sm:bottom-5 sm:right-5">
      {open && (
        <section
          role="dialog"
          aria-modal="false"
          aria-label="WorkPilot AI assistant"
          onKeyDown={(event) => {
            if (event.key === 'Escape') setOpen(false);
          }}
          className="assistant-panel mb-3 flex h-[min(44rem,calc(100dvh-5.5rem))] w-[min(28rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-violet-300/20 bg-[#19112B] shadow-[0_20px_70px_rgba(0,0,0,0.55)]"
        >
          <header className="shrink-0 border-b border-white/8 bg-violet-500/8 px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-violet-300/15 bg-violet-400/10 text-lg text-violet-200" aria-hidden="true">✦</span>
                <div className="min-w-0">
                  <h2 className="assistant-panel-title text-sm font-semibold text-white">WorkPilot AI</h2>
                  <p className="mt-0.5 truncate text-[10px] text-[#A99DBD]">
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
                  className="rounded-lg px-2 py-1.5 text-[10px] text-[#B7ADC9] hover:bg-white/10 hover:text-white disabled:opacity-50"
                >
                  {historyOpen ? 'Back to chat' : 'History'}
                </button>
                <button type="button" disabled={busy} onClick={startNewChat} title="Start a new chat" aria-label="Start a new chat" className="rounded-lg px-2 py-1.5 text-[10px] text-[#B7ADC9] hover:bg-white/10 hover:text-white disabled:opacity-50">
                  New chat
                </button>
                <button type="button" onClick={() => setOpen(false)} aria-label="Close assistant" className="rounded-lg px-2 py-1.5 text-sm text-[#B7ADC9] hover:bg-white/10 hover:text-white">
                  ×
                </button>
              </div>
            </div>
            <label className="mt-3 flex items-center gap-2 text-[10px] font-medium text-[#A99DBD]">
              <span className="shrink-0">Search context</span>
              <select
                aria-label="Choose assistant project context"
                value={projectScopeId}
                onChange={(event) => setProjectScopeId(event.target.value)}
                disabled={busy}
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#211833] px-2.5 py-2 text-[11px] text-[#E5DDF2] outline-none focus:border-violet-300/40"
              >
                <option value="">All projects I can access</option>
                {documentProjects.map((project) => (
                  <option key={project.id} value={project.id}>{project.name}</option>
                ))}
              </select>
            </label>
          </header>

          {historyOpen ? (
            <div className="flex-1 overflow-y-auto px-3 py-4" aria-label="Private chat history">
              <p className="mb-1 text-xs font-semibold text-[#D8D0E7]">Saved chats</p>
              <p className="mb-3 text-[10px] text-[#9487AA]">Only you can see your conversations.</p>
              {historyLoading ? (
                <p className="py-4 text-center text-[10px] text-[#9487AA]" role="status">Loading history…</p>
              ) : conversations.length ? (
                <div className="space-y-2">
                  {conversations.map((conversation) => (
                    <button
                      key={conversation.id}
                      type="button"
                      disabled={busy}
                      onClick={() => void openConversation(conversation.id)}
                      className="block w-full rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5 text-left hover:bg-violet-500/[0.07] disabled:opacity-50"
                    >
                      <span className="block truncate text-[11px] font-medium">{conversation.title}</span>
                      <span className="mt-1 block text-[9px] text-[#9487AA]">
                        {formatIndianDateTime(conversation.updated_at)}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="rounded-xl border border-white/[0.07] px-3 py-4 text-center text-[10px] text-[#9487AA]">
                  {projectScopeId ? 'No saved chats for this project yet.' : 'No saved chats yet.'}
                </p>
              )}
            </div>
          ) : (
          <div className="flex-1 space-y-3 overflow-y-auto px-3 py-4" aria-live="polite" aria-relevant="additions text">
            {messages.map((item) => (
              <article key={item.id} className={`flex gap-2 ${item.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {item.role === 'assistant' && <span aria-hidden="true" className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-violet-400/10 text-xs text-violet-200">✦</span>}
                <div className={`max-w-[88%] rounded-2xl px-3 py-2.5 text-xs leading-5 ${item.role === 'user' ? 'assistant-message-user rounded-br-md bg-violet-500/25 text-white' : 'rounded-bl-md border border-white/[0.04] bg-white/[0.045] text-[#E5DDF2]'}`}>
                  <p className="whitespace-pre-wrap">{item.content}</p>
                  {item.sources?.length ? (
                    <div className="mt-2 border-t border-white/10 pt-2">
                      <p className="mb-1 text-[9px] font-semibold uppercase tracking-wide text-[#9487AA]">Sources</p>
                      <div className="flex flex-wrap gap-1">
                        {item.sources.map((source) => (
                          <span key={source.document_id} title={source.filename} className="max-w-full truncate rounded-md border border-violet-300/10 bg-violet-400/5 px-1.5 py-0.5 text-[9px] text-violet-200">
                            {source.filename}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}
                {item.approvalAction && (
                  <div className="mt-2 rounded-xl border border-amber-300/15 bg-amber-400/5 p-2.5">
                    <p className="text-[11px] text-amber-100">
                      Approve {item.approvalAction.full_name} ({item.approvalAction.email})?
                    </p>
                    <button
                      type="button"
                      disabled={busy || item.approvalCompleted}
                      onClick={() => void approveMember(item.id, item.approvalAction!)}
                      className="assistant-action-button mt-2 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50"
                    >
                      {item.approvalCompleted ? 'Request approved' : 'Confirm approval'}
                    </button>
                  </div>
                )}
                </div>
                {item.role === 'user' && <span aria-hidden="true" className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-[9px] font-semibold text-[#D8D0E7]">YOU</span>}
              </article>
            ))}
            {messages.length === 1 && !busy && (
              <div className="pt-2">
                <p className="mb-2 px-1 text-[10px] font-medium text-[#9487AA]">Try asking</p>
                <div className="space-y-2">
                  {suggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => void submitMessage(suggestion)}
                      className="assistant-suggestion block w-full rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5 text-left text-[11px] leading-4 transition hover:border-violet-300/20 hover:bg-violet-500/[0.07]"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {busy && <p className="text-center text-[10px] text-[#9487AA]" role="status">{busyLabel}</p>}
            <div ref={messagesEndRef} />
          </div>
          )}

          {canUpload && (
            <div className="shrink-0 border-t border-white/8">
              <button
                type="button"
                aria-expanded={toolsOpen}
                onClick={() => setToolsOpen((value) => !value)}
                className="flex w-full items-center justify-between px-4 py-2.5 text-left hover:bg-white/[0.025]"
              >
                <span>
                  <span className="block text-[11px] font-semibold text-[#D8D0E7]">Documents & project planning</span>
                  <span className="mt-0.5 block text-[9px] text-[#9487AA]">
                    {uploadedDocumentIds.length ? `${uploadedDocumentIds.length} document${uploadedDocumentIds.length === 1 ? '' : 's'} ready` : 'Upload a project brief or reference'}
                  </span>
                </span>
                <span aria-hidden="true" className="text-sm text-violet-200">{toolsOpen ? '−' : '+'}</span>
              </button>
              {toolsOpen && (
                <div className="space-y-2.5 border-t border-white/[0.06] bg-black/10 px-3 py-3">
                  <div className="flex gap-2">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-violet-300/20 bg-violet-500/[0.035] px-2.5 py-2 text-[10px] text-[#B7ADC9] hover:border-violet-300/40">
                      <span aria-hidden="true" className="text-violet-200">↑</span>
                      <span className="min-w-0 truncate">{selectedFile?.name ?? 'Choose a PDF, DOCX, TXT, or MD'}</span>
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
                    <button type="button" disabled={busy || !selectedFile} onClick={() => void uploadDocument()} className="assistant-action-button rounded-lg bg-violet-500/20 px-3 text-[10px] font-semibold text-violet-100 hover:bg-violet-500/30 disabled:cursor-not-allowed disabled:opacity-40">
                      {busy && busyLabel.startsWith('Reading') ? 'Reading…' : 'Upload'}
                    </button>
                  </div>
                  <p className="text-[9px] text-[#827594]">Maximum 2 MB. Private drafts are visible only to you and your Company Admin.</p>
                  <label className="block text-[9px] font-medium text-[#9487AA]">
                    Share with a project (optional)
                    <select
                      aria-label="Associate uploaded document with project"
                      value={uploadProjectId}
                      onChange={(event) => setUploadProjectId(event.target.value)}
                      className="mt-1 w-full rounded-lg border border-white/10 bg-[#211833] px-2.5 py-2 text-[10px] text-[#D8D0E7]"
                    >
                      <option value="">Keep as a private draft</option>
                      {documentProjects.map((project) => (
                        <option key={project.id} value={project.id}>{project.name}</option>
                      ))}
                    </select>
                  </label>
                  {uploadLabel && <p role="status" className="text-[10px] text-emerald-300">{uploadLabel}</p>}
                  {isManager && uploadedDocumentIds.length > 0 && (
                    <button type="button" disabled={busy} onClick={() => void generatePlan()} className="assistant-action-button w-full rounded-lg bg-violet-500/20 px-3 py-2.5 text-[10px] font-semibold text-violet-100 hover:bg-violet-500/30 disabled:opacity-50">
                      {busy && busyLabel.startsWith('Building') ? 'Drafting…' : 'Draft project and tasks'}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {draft && (
            <div className="max-h-64 shrink-0 space-y-2 overflow-y-auto border-t border-violet-300/15 bg-violet-500/5 p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[9px] font-semibold uppercase tracking-wide text-violet-200">Review before creating</p>
                  <p className="mt-1 text-xs font-semibold text-white">{draft.plan.name}</p>
                </div>
                <button type="button" onClick={() => setDraft(null)} aria-label="Discard project draft" className="rounded-md px-2 py-1 text-xs text-[#A99DBD] hover:bg-white/10">×</button>
              </div>
              <p className="text-[10px] leading-4 text-[#B7ADC9]">{draft.plan.description}</p>
              <p className="text-[10px] text-violet-200">
                Project members: {draft.plan.members.map((member) => `${member.member_name ?? `Member ${member.user_id}`} (${member.role_in_project})`).join(', ')}
              </p>
              <ul className="space-y-1 text-[10px] text-[#D8D0E7]">
                {draft.plan.tasks.slice(0, 5).map((task, index) => (
                  <li key={`${task.title}-${index}`}>
                    {task.title} · {task.priority} · {task.estimated_hours}h
                    {task.assignee_name ? ` · ${task.assignee_name}` : ' · unassigned'}
                  </li>
                ))}
                {draft.plan.tasks.length > 5 && <li>and {draft.plan.tasks.length - 5} more…</li>}
              </ul>
              <p className="text-[9px] text-[#9487AA]">Dates: {draft.plan.start_date} – {draft.plan.target_end_date}</p>
              <div className="flex gap-2">
                <button type="button" disabled={busy} onClick={() => void confirmPlan()} className="assistant-action-button flex-1 rounded-lg bg-emerald-500/20 px-3 py-2.5 text-[10px] font-semibold text-emerald-200 disabled:opacity-50">
                  {busy && busyLabel.startsWith('Creating') ? 'Creating…' : 'Confirm and create'}
                </button>
              </div>
            </div>
          )}
          {createdProject && (
            <p className="border-t border-emerald-400/15 px-3 py-2 text-[11px] text-emerald-200">
              Created <a href="/manager/projects" className="font-semibold underline underline-offset-2">{createdProject.project_name}</a> with {createdProject.task_count} tasks.
            </p>
          )}

          {error && (
            <div role="alert" className="flex shrink-0 items-start justify-between gap-3 border-t border-rose-400/15 bg-rose-500/[0.035] px-3 py-2 text-[10px] leading-4 text-rose-300">
              <span>{error}</span>
              <button type="button" aria-label="Dismiss error" onClick={() => setError('')} className="shrink-0 text-rose-200 hover:text-white">×</button>
            </div>
          )}
          <form ref={formRef} onSubmit={sendMessage} className="flex shrink-0 items-end gap-2 border-t border-white/8 bg-[#19112B] p-3">
            <textarea
              ref={composerRef}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              onKeyDown={handleComposerKeyDown}
              placeholder="Ask about a project, task, or document…"
              maxLength={4000}
              aria-label="Message the AI assistant"
              rows={1}
              className="max-h-24 min-h-11 min-w-0 flex-1 resize-none rounded-xl border border-white/10 bg-white/[0.04] px-3 py-3 text-xs leading-5 text-white outline-none placeholder:text-[#827594] focus:border-violet-300/40"
            />
            <button type="submit" disabled={busy || !message.trim()} aria-label="Send message" className="assistant-action-button flex h-11 shrink-0 items-center justify-center rounded-xl bg-violet-500/25 px-3 text-xs font-semibold text-violet-100 hover:bg-violet-500/35 disabled:cursor-not-allowed disabled:opacity-40">
              Send
            </button>
          </form>
          <p className="shrink-0 bg-[#19112B] pb-2 text-center text-[9px] text-[#76698D]">Enter to send · Shift + Enter for a new line</p>
        </section>
      )}
      <button
        type="button"
        aria-label={open ? 'Close AI assistant' : 'Open AI assistant'}
        title={open ? 'Close assistant' : 'Open assistant'}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="assistant-launcher group relative ml-auto flex h-16 w-16 items-center justify-center rounded-full border border-violet-200 bg-white p-1 shadow-[0_8px_24px_rgba(30,18,53,0.2)] transition duration-200 hover:-translate-y-0.5 hover:bg-[#F9F7FF] hover:shadow-[0_12px_30px_rgba(30,18,53,0.25)] active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#100B1D]"
      >
        <span aria-hidden="true" className="assistant-bot-mascot flex h-14 w-14 items-center justify-center rounded-full border-2 border-white bg-gradient-to-br from-violet-600 to-indigo-500 shadow-lg">
          <span className="assistant-bot-float relative flex h-full w-full items-center justify-center">
            <svg viewBox="0 0 32 32" className="h-10 w-10" fill="none">
              <path d="M16 6V3.5" stroke="white" strokeWidth="2" strokeLinecap="round" />
              <circle cx="16" cy="3" r="2" fill="#FDE68A" />
              <rect x="5" y="8" width="22" height="19" rx="7" fill="white" />
              <rect x="8" y="12" width="16" height="8" rx="4" fill="#5B35A5" />
              <circle cx="12.5" cy="16" r="1.25" fill="white" />
              <circle cx="19.5" cy="16" r="1.25" fill="white" />
              <path d="M12.5 23H19.5" stroke="#5B35A5" strokeWidth="2" strokeLinecap="round" />
              <path d="M5 15H3.5M28.5 15H27" stroke="white" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white bg-emerald-400" />
          </span>
        </span>
      </button>
    </div>
  );
};

export default AssistantWidget;
