
import React, { useState, useEffect, useCallback } from 'react';
import { IconActivity, IconAlertOctagon, IconArrowUpRight, IconCalendar, IconChartNoAxesCombined, IconCheckCircle2, IconCircleAlert, IconClipboardList, IconClock, IconDownload, IconInfo, IconMessageSquare, IconRefresh, IconSend, IconShieldCheck, IconSpinner, IconTarget } from '../../icons';

import { useAuth } from '../../context/AuthContext';
import { useProject } from '../../context/ProjectContext';
import { api } from '../../services/api';
import type { DailyUpdate, ExtractedSignal, Task } from '../../types';
import { formatIndianDate } from '../../utils/date';
import { useVisibleInterval } from '../../hooks/useVisibleInterval';
import { DATA_REFRESH_INTERVAL_MS } from '../../utils/timing';

const SIGNAL_LABELS: Record<ExtractedSignal['kind'], string> = {
  PLANNED: 'Planned work',
  UNPLANNED_PROJECT: 'Unplanned project work',
  UNPLANNED_OTHER: 'Other work',
  REWORK: 'Rework',
  BLOCKER: 'Possible blocker',
  DEPENDENCY: 'Waiting on another task',
  SCOPE_CHANGE: 'New scope found',
};

const C = {
  bg: 'var(--ui-canvas)',
  panel: 'var(--ui-surface)',
  panel2: 'var(--ui-surface-raised)',
  purple: 'var(--ui-accent)',
  lilac: 'var(--ui-text)',
  muted: 'var(--ui-muted)',
  white: 'var(--ui-text)',
  border: 'var(--ui-border)',
};

export const DailyUpdatesView: React.FC = () => {
  const { user, isManager } = useAuth();
  const { activeProject } = useProject();
  const activeProjectId = activeProject?.id;
  const activeProjectIdRef = React.useRef(activeProjectId);
  activeProjectIdRef.current = activeProjectId;

  const [updates, setUpdates] = useState<DailyUpdate[]>([]);
  const [myTasks, setMyTasks] = useState<Task[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<number | undefined>();
  const [progressPct, setProgressPct] = useState(0);
  const [isBlocked, setIsBlocked] = useState(false);
  const [blockerNotes, setBlockerNotes] = useState('');
  const [updateNotes, setUpdateNotes] = useState('');
  const [githubCommitUrl, setGithubCommitUrl] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAnalyzingProgress, setIsAnalyzingProgress] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submittedAgendaDrift, setSubmittedAgendaDrift] = useState<DailyUpdate['agenda_drift']>(null);
  const [agendaDriftNote, setAgendaDriftNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [analysisToken, setAnalysisToken] = useState<string | null>(null);
  const [manualProgressMode, setManualProgressMode] = useState(false);
  const [progressAnalysis, setProgressAnalysis] = useState<string | null>(null);
  const [progressAnalysisError, setProgressAnalysisError] = useState(false);
  const [signals, setSignals] = useState<ExtractedSignal[]>([]);
  const [isDownloading, setIsDownloading] = useState(false);
  const [removedSignals, setRemovedSignals] = useState<number[]>([]);

  const loadUpdates = useCallback(async () => {
    if (!user || activeProjectId === undefined) {
      setUpdates([]);
      return;
    }

    const data = await api.getDailyUpdates({
      project_id: activeProjectId,
      ...(isManager ? {} : { user_id: user.id }),
    });
    if (activeProjectIdRef.current !== activeProjectId) return;
    setUpdates(data);
  }, [user, activeProjectId, isManager]);

  const loadTasks = useCallback(async (syncForm = true) => {
    if (!user || activeProjectId === undefined) {
      setMyTasks([]);
      setSelectedTaskId(undefined);
      setProgressPct(0);
      setIsBlocked(false);
      setBlockerNotes('');
      return;
    }

    const data = await api.getTasks({
      project_id: activeProjectId,
      ...(user.role === 'MANAGER' ? {} : { assignee_id: user.id }),
    });
    if (activeProjectIdRef.current !== activeProjectId) return;
    setMyTasks(data);

    const selected = data.find((task) => task.id === selectedTaskId);
    const taskToUse = selected ?? data[0];

    setSelectedTaskId((currentId) => {
      const currentTask = data.find((task) => task.id === currentId);
      return currentTask?.id ?? data[0]?.id;
    });

    if (!syncForm && selected) return;

    if (taskToUse) {
      setProgressPct(taskToUse.progress_pct);
      setIsBlocked(taskToUse.is_blocked);
      setBlockerNotes(taskToUse.blocker_reason || '');
    } else {
      setProgressPct(0);
      setIsBlocked(false);
      setBlockerNotes('');
    }
  }, [user, activeProjectId, selectedTaskId]);

  const refreshData = useCallback(async () => {
    await Promise.all([loadUpdates(), loadTasks()]);
  }, [loadUpdates, loadTasks]);

  useVisibleInterval(() => loadTasks(false).catch((error) =>
      console.error('Failed to refresh assigned tasks:', error),
    ), DATA_REFRESH_INTERVAL_MS);

  useEffect(() => {
    let cancelled = false;

    const initialize = async () => {
      if (!user || activeProjectId === undefined) {
        setUpdates([]);
        setMyTasks([]);
        setSelectedTaskId(undefined);
        setAnalysisToken(null);
        setManualProgressMode(false);
        setProgressAnalysis(null);
        setSignals([]);
        setRemovedSignals([]);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setErrorMsg(null);
      setUpdates([]);
      setMyTasks([]);
      setSelectedTaskId(undefined);
      setAnalysisToken(null);
      setManualProgressMode(false);
      setProgressAnalysis(null);
      setSignals([]);
      setRemovedSignals([]);

      try {
        const [updateData, taskData] = await Promise.all([
          api.getDailyUpdates({
            project_id: activeProjectId,
            user_id: user.id,
          }),
          api.getTasks(
            {
              project_id: activeProjectId,
              ...(user.role === 'MANAGER' ? {} : { assignee_id: user.id }),
            },
          ),
        ]);

        if (cancelled) return;

        setUpdates(updateData);
        setMyTasks(taskData);

        const firstTask = taskData[0];

        setSelectedTaskId((currentId) => {
          const selected = taskData.find((task) => task.id === currentId);
          return selected?.id ?? firstTask?.id;
        });

        if (firstTask) {
          setProgressPct(firstTask.progress_pct);
          setIsBlocked(firstTask.is_blocked);
          setBlockerNotes(firstTask.blocker_reason || '');
        } else {
          setProgressPct(0);
          setIsBlocked(false);
          setBlockerNotes('');
        }
      } catch (error) {
        console.error('Failed to load daily update data:', error);

        if (!cancelled) {
          setErrorMsg(
            'Unable to load your tasks and updates. Please try again.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void initialize();

    return () => {
      cancelled = true;
    };
  }, [user, activeProjectId]);

  const handleDownload = async () => {
    if (!user || isDownloading || isManager) return;

    setIsDownloading(true);
    setErrorMsg(null);

    try {
      await api.downloadDailyUpdates({
        project_id: activeProjectId,
        user_id: user.id,
      });
    } catch (error: unknown) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Download failed. Please try again.',
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const handleTaskSelect = (taskId: number) => {
    setSelectedTaskId(taskId);
    setSuccessMsg(null);
    setSubmittedAgendaDrift(null);
    setAgendaDriftNote(null);
    setErrorMsg(null);
    setAnalysisToken(null);
    setManualProgressMode(false);
    setProgressAnalysis(null);
    setSignals([]);
    setRemovedSignals([]);

    const task = myTasks.find((item) => item.id === taskId);

    if (task) {
      setProgressPct(task.progress_pct);
      setIsBlocked(task.is_blocked);
      setBlockerNotes(task.blocker_reason || '');
    }
  };

  useEffect(() => {
    setGithubCommitUrl('');
  }, [selectedTaskId]);

  const handleAnalyzeProgress = async (manualProgressPct?: number) => {
    if (!selectedTaskId || updateNotes.trim().length < 5 || isAnalyzingProgress) return;

    setIsAnalyzingProgress(true);
    setAnalysisToken(null);
    setManualProgressMode(false);
    setProgressAnalysis(null);
    setProgressAnalysisError(false);
    setSignals([]);
    setRemovedSignals([]);

    try {
      const estimate = await api.analyzeDailyUpdateProgress({
        task_id: selectedTaskId,
        update_notes: updateNotes.trim(),
        manual_progress_pct: manualProgressPct,
      });
      setProgressPct(estimate.progress_pct);
      setAnalysisToken(estimate.analysis_token);
      setManualProgressMode(!estimate.ai_available);
      setSignals(estimate.signals ?? []);
      setProgressAnalysisError(!estimate.ai_available);
      setProgressAnalysis(
        estimate.ai_available
          ? `AI estimates ${estimate.progress_pct}%. ${estimate.explanation}`
          : estimate.explanation,
      );
    } catch (error: unknown) {
      console.error('Failed to analyze daily update progress:', error);
      setProgressAnalysisError(true);
      setProgressAnalysis(
        error instanceof Error
          ? error.message
          : 'Unable to analyze progress. Please try again.',
      );
    } finally {
      setIsAnalyzingProgress(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!selectedTaskId || isSubmitting) return;

    if (isBlocked && !blockerNotes.trim()) {
      setErrorMsg('Please describe the blocker before submitting.');
      return;
    }
    if (!analysisToken) {
      setErrorMsg('Analyze the work update before submitting.');
      return;
    }
    setIsSubmitting(true);
    setSuccessMsg(null);
    setSubmittedAgendaDrift(null);
    setAgendaDriftNote(null);
    setErrorMsg(null);

    try {
      // 1. Submit the daily report.
      const submittedUpdate = await api.submitDailyUpdate({
        task_id: selectedTaskId,
        analysis_token: analysisToken,
        rejected_signal_indexes: removedSignals,
        is_blocked: isBlocked,
        blocker_notes: isBlocked ? blockerNotes.trim() : undefined,
        update_notes: updateNotes.trim(),
        github_commit_url: githubCommitUrl.trim() || undefined,
      });
      setSubmittedAgendaDrift(submittedUpdate.agenda_drift ?? null);
      setAgendaDriftNote(submittedUpdate.agenda_drift_note ?? null);
      setProgressPct(submittedUpdate.progress_pct);
      setAnalysisToken(null);
      setSignals([]);
      setRemovedSignals([]);
      setMyTasks((tasks) =>
        tasks.map((task) =>
          task.id === submittedUpdate.task_id
            ? { ...task, progress_pct: submittedUpdate.progress_pct }
            : task,
        ),
      );

      // 2. Refresh update history and task data automatically.
      // If either refresh fails, the report may still have been saved.
      try {
        await refreshData();
      } catch (refreshError) {
        console.error('Report saved, but refreshing data failed:', refreshError);
        setErrorMsg(
          'Your report was submitted, but the latest data could not be refreshed. Please use Refresh data to try again.'
        );
      }

      let commitReviewMessage =
        'No commit link was provided; your manager can review the update notes.';
      if (githubCommitUrl.trim()) {
        try {
          const verification = await api.verifyDailyUpdateCommit(
            submittedUpdate.id,
            true,
          );
          commitReviewMessage = verification.verified
            ? `GitHub confirmed the commit exists (${verification.commit?.short_sha ?? 'commit found'}).`
            : `The commit could not be verified: ${verification.message} Your update was still submitted to your manager.`;
        } catch (verificationError) {
          console.error('Daily update saved, but commit verification failed:', verificationError);
          commitReviewMessage =
            'Your update was submitted, but GitHub verification could not be completed. Your manager can check it from project history.';
        }
      }

      // 3. Show success and reset the notes field.
      setSuccessMsg(
        `Daily report submitted. AI updated task progress to ${submittedUpdate.progress_pct}%. ${commitReviewMessage}`
      );

      setUpdateNotes('');
      setGithubCommitUrl('');
      setProgressAnalysis(null);
    } catch (error: unknown) {
      console.error('Failed to submit daily update:', error);

      setErrorMsg(
        error instanceof Error
          ? error.message
          : 'Failed to submit your report. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRefresh = async () => {
    setIsLoading(true);
    setErrorMsg(null);

    try {
      await refreshData();
      setSuccessMsg('Your tasks and daily update history are up to date.');
    } catch (error) {
      console.error('Failed to refresh daily update data:', error);
      setErrorMsg('Refresh failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const selectedTask = myTasks.find((task) => task.id === selectedTaskId);

  const completedTasks = myTasks.filter(
    (task) => task.progress_pct === 100
  ).length;

  const blockedTasks = myTasks.filter((task) => task.is_blocked).length;

  const formatDate = (date: string) => {
    if (!date) return 'Date unavailable';

    const formattedDate = formatIndianDate(date);
    return formattedDate === '—' ? date : formattedDate;
  };

  return (
    <div
      className="daily-updates min-h-full space-y-7 p-4 sm:p-6 lg:p-8"
      style={{
        background: C.bg,
        color: C.white,
        fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
      }}
    >
      {/* Background glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute -right-40 -top-40 h-96 w-96 rounded-full blur-3xl"
          style={{ background: 'rgba(100,116,139,.06)' }}
        />
        <div
          className="absolute -bottom-40 left-1/4 h-96 w-96 rounded-full blur-3xl"
          style={{ background: 'rgba(100,116,139,.04)' }}
        />
      </div>

      <div className="relative mx-auto max-w-7xl space-y-7">
        {/* Header */}
        <header className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div>
            <div
              className="mb-3 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.2em]"
              style={{
                borderColor: C.border,
                background: 'var(--ui-accent-soft)',
                color: C.purple,
              }}
            >
              <IconActivity size={13} />
              Workforce intelligence
            </div>

            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Daily standup{' '}
              <span
                style={{
                  color: 'var(--ui-accent)',
                }}
              >
                updates
              </span>
            </h1>

            <p
              className="mt-2 max-w-2xl text-sm leading-6"
              style={{ color: C.muted }}
            >
              Capture progress, communicate blockers, and keep your project
              intelligence up to date.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2 self-start sm:self-auto">
            {!isManager && (
              <button
                type="button"
                onClick={() => void handleDownload()}
                disabled={isDownloading || updates.length === 0}
                title={
                  updates.length === 0
                    ? 'No daily updates to download yet'
                    : 'Download your daily updates as Excel'
                }
                className="inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold transition hover:bg-white/5 disabled:opacity-50"
                style={{ borderColor: C.border, color: C.lilac }}
              >
                {isDownloading ? (
                  <IconSpinner size={15} className="animate-spin" />
                ) : (
                  <IconDownload size={15} />
                )}
                {isDownloading ? 'Preparing…' : 'Download Excel'}
              </button>
            )}

            <button
              type="button"
              onClick={handleRefresh}
              disabled={isLoading}
              className="inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold transition hover:bg-white/5 disabled:opacity-50"
              style={{ borderColor: C.border, color: C.lilac }}
            >
              <IconRefresh
                size={15}
                className={isLoading ? 'animate-spin' : ''}
              />
              Refresh data
            </button>
          </div>
        </header>

        {/* Respectful AI principle */}
        <section
          className="rounded-2xl border p-4 sm:p-5"
          style={{
            borderColor: C.border,
            background: 'var(--ui-surface-raised)',
          }}
        >
          <div className="flex items-start gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
              style={{
                background: 'var(--ui-accent-soft)',
                color: C.purple,
              }}
            >
              <IconShieldCheck size={20} />
            </div>

            <div>
              <h2 className="text-sm font-bold" style={{ color: C.lilac }}>
                WorkPilot principle: progress without pressure
              </h2>
              <p
                className="mt-1 text-xs leading-6 sm:text-sm"
                style={{ color: C.muted }}
              >
                Missing daily updates are treated as unknown information,
                never as proof that work has not occurred. Updates support
                project visibility while respecting engineering focus and
                autonomous workflows.
              </p>
            </div>
          </div>
        </section>

        {/* Summary cards */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[
            {
              label: user?.role === 'MANAGER' ? 'Team tasks' : 'Assigned tasks',
              value: myTasks.length,
              description:
                user?.role === 'MANAGER'
                  ? 'Tasks in projects you manage'
                  : 'Tasks assigned to you',
              icon: IconClipboardList,
              color: 'var(--ui-accent)',
            },
            {
              label: 'Completed tasks',
              value: completedTasks,
              description: 'At 100% completion',
              icon: IconCheckCircle2,
              color: 'var(--ui-success)',
            },
            {
              label: 'Blocked tasks',
              value: blockedTasks,
              description: 'Need attention',
              icon: IconAlertOctagon,
              color: 'var(--ui-danger)',
            },
          ].map((stat) => {
            const Icon = stat.icon;

            return (
              <div
                key={stat.label}
                className="rounded-2xl border p-5 transition duration-200 hover:-translate-y-0.5"
                style={{
                  borderColor: C.border,
                  background: C.panel,
                }}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-medium" style={{ color: C.muted }}>
                      {stat.label}
                    </p>
                    <p className="mt-3 text-3xl font-bold tracking-tight">
                      {stat.value}
                    </p>
                    <p className="mt-1 text-[11px]" style={{ color: C.muted }}>
                      {stat.description}
                    </p>
                  </div>

                  <div
                    className="rounded-xl p-3"
                    style={{
                      background: `color-mix(in srgb, ${stat.color} 12%, transparent)`,
                      color: stat.color,
                    }}
                  >
                    <Icon size={20} />
                  </div>
                </div>
              </div>
            );
          })}
        </section>

        {/* Feedback */}
        {successMsg && (
          <div
            role="status"
            className="flex items-start gap-3 rounded-xl border p-4 text-sm"
            style={{
              borderColor: 'var(--ui-success-border)',
              background: 'var(--ui-success-bg)',
              color: 'var(--ui-success)',
            }}
          >
            <IconCheckCircle2 size={18} className="mt-0.5 shrink-0" />
            <div className="space-y-1">
              <p>{successMsg}</p>
              <p className="text-xs" style={{ color: C.muted }}>
                {submittedAgendaDrift
                  ? `Agenda check: ${submittedAgendaDrift.alignment_status.replaceAll('_', ' ')} · score ${submittedAgendaDrift.alignment_score}/100 · confidence ${submittedAgendaDrift.confidence_score}%.`
                  : agendaDriftNote ?? 'No agenda check result was returned for this update.'}
              </p>
            </div>
          </div>
        )}

        {submittedAgendaDrift && (
          <section
            aria-live="polite"
            className="space-y-4 rounded-2xl border p-5"
            style={{
              borderColor: 'var(--ui-border)',
              background: 'var(--ui-surface)',
              color: C.white,
            }}
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold" style={{ color: C.lilac }}>
                  Agenda alignment result
                </h2>
                <span
                  className="rounded-full border px-3 py-1 text-xs font-semibold"
                  style={{
                    color: submittedAgendaDrift.alignment_status === 'OFF_TRACK'
                      ? 'var(--ui-danger)'
                      : 'var(--ui-text)',
                    borderColor: submittedAgendaDrift.alignment_status === 'OFF_TRACK'
                      ? 'var(--ui-danger-border)'
                      : 'var(--ui-border)',
                    background: submittedAgendaDrift.alignment_status === 'OFF_TRACK'
                      ? 'var(--ui-danger-bg)'
                      : 'var(--ui-surface-raised)',
                  }}
                >
                  {submittedAgendaDrift.alignment_status.replaceAll('_', ' ')}
                </span>
              </div>
              <p className="mt-2 text-xs font-medium" style={{ color: C.muted }}>
                Task: {myTasks.find((task) => task.id === selectedTaskId)?.title ?? 'Selected task'}
              </p>
              <p className="mt-2 text-sm leading-6" style={{ color: C.muted }}>
                {submittedAgendaDrift.drift_explanation}
              </p>
            </div>

            {submittedAgendaDrift.recommended_actions.length > 0 ? (
              <div>
                <h3 className="text-sm font-semibold" style={{ color: C.lilac }}>What to do next</h3>
                <ol className="mt-2 list-inside list-decimal space-y-1.5 text-sm" style={{ color: C.muted }}>
                  {submittedAgendaDrift.recommended_actions.map((action, index) => (
                    <li key={`${action}-${index}`}>{action}</li>
                  ))}
                </ol>
              </div>
            ) : submittedAgendaDrift.alignment_status !== 'ALIGNED' ? (
              <p className="text-sm leading-5" style={{ color: C.muted }}>
                No specific next steps were generated. Add task details or provide clarification before acting.
              </p>
            ) : null}

            <div className="rounded-xl p-3 text-sm" style={{ background: 'var(--ui-surface-raised)', color: C.muted }}>
              {submittedAgendaDrift.manager_notified ? (
                <p>Your manager was notified to review this potential drift.</p>
              ) : submittedAgendaDrift.recovery_proposal_id ? (
                <p>
                  An advisory recovery proposal was created for manager review
                  {submittedAgendaDrift.recovery_proposal_status
                    ? ` (${submittedAgendaDrift.recovery_proposal_status.replaceAll('_', ' ').toLowerCase()})`
                    : ''}. No task changes happen until a manager approves them.
                </p>
              ) : submittedAgendaDrift.alignment_status === 'ALIGNED' ? (
                <p>This update aligns with the task; no recovery plan is needed.</p>
              ) : isManager ? (
                <p>Use these self-directed steps to improve this task; no manager escalation or approval is needed.</p>
              ) : (
                <p>No drift alert or recovery plan was created. Add more detail if the work needs clarification.</p>
              )}
            </div>

            <div className="flex flex-wrap gap-3 text-sm">
              <a
                href={isManager ? '/manager/agenda-drift' : '/employee/agenda-drift'}
                className="font-semibold underline underline-offset-2"
                style={{ color: C.purple }}
              >
                Open Agenda Alignment
              </a>
              {isManager && submittedAgendaDrift.recovery_proposal_id && (
                <a
                  href="/manager/recovery"
                  className="font-semibold underline underline-offset-2"
                  style={{ color: C.purple }}
                >
                  Review recovery plan
                </a>
              )}
            </div>
          </section>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border p-4 text-sm"
            style={{
              borderColor: 'var(--ui-danger-border)',
              background: 'var(--ui-danger-bg)',
              color: 'var(--ui-danger)',
            }}
          >
            <IconCircleAlert size={18} className="mt-0.5 shrink-0" />
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="ml-auto text-xs font-bold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Main content */}
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(300px,.8fr)]">
          {/* Submission form */}
          <section
            className="overflow-hidden rounded-2xl border"
            style={{
              borderColor: C.border,
              background: C.panel,
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <div
              className="border-b px-5 py-5 sm:px-6"
              style={{
                borderColor: C.border,
                background: 'var(--ui-surface-raised)',
              }}
            >
              <div className="flex items-center gap-3">
                <div
                  className="flex h-11 w-11 items-center justify-center rounded-xl"
                  style={{
                    background: 'var(--ui-accent)',
                    color: '#FFFFFF',
                  }}
                >
                  <IconSend size={19} />
                </div>

                <div>
                  <h2 className="text-base font-bold">
                    Submit today's update
                  </h2>
                  <p className="mt-1 text-xs" style={{ color: C.muted }}>
                          {activeProject
                            ? `Project: ${activeProject.name}. Choose a task from this project.`
                            : 'Select a project to view its tasks and submit an update.'}
                  </p>
                </div>
              </div>
            </div>

            {isLoading ? (
              <div
                className="flex min-h-72 flex-col items-center justify-center gap-3 p-8"
                style={{ color: C.muted }}
              >
                <IconSpinner
                  size={28}
                  className="animate-spin"
                  style={{ color: C.purple }}
                />
                <p className="text-sm">
                  {user?.role === 'MANAGER'
                    ? 'Loading project tasks...'
                    : 'Loading your tasks...'}
                </p>
              </div>
            ) : myTasks.length === 0 ? (
              <div className="flex min-h-72 flex-col items-center justify-center p-8 text-center">
                <div
                  className="mb-4 rounded-2xl p-4"
                  style={{
                    background: 'var(--ui-accent-soft)',
                    color: C.purple,
                  }}
                >
                  <IconClipboardList size={28} />
                </div>
                <h3 className="text-base font-bold">
                  {user?.role === 'MANAGER'
                    ? 'No project tasks yet'
                    : 'No assigned tasks yet'}
                </h3>
                <p
                  className="mt-2 max-w-sm text-sm leading-6"
                  style={{ color: C.muted }}
                >
                  {user?.role === 'MANAGER'
                    ? 'Tasks in projects you manage will appear here.'
                    : 'Once a task is assigned to you, you can submit progress and share blockers here.'}
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-6 p-5 sm:p-6">
                <div>
                  <label
                    htmlFor="daily-task"
                    className="mb-2 block text-xs font-semibold"
                    style={{ color: C.lilac }}
                  >
                    Select task <span style={{ color: C.purple }}>*</span>
                  </label>

                  <select
                    id="daily-task"
                    required
                    value={selectedTaskId ?? ''}
                    onChange={(event) =>
                      handleTaskSelect(Number(event.target.value))
                    }
                    className="w-full rounded-xl border px-4 py-3 text-sm outline-none transition focus:ring-2"
                    style={{
                      borderColor: C.border,
                      background: C.panel2,
                      color: C.white,
                    }}
                  >
                    {myTasks.map((task) => (
                      <option key={task.id} value={task.id}>
                        #{task.id} · {task.title} ({task.status})
                      </option>
                    ))}
                  </select>

                  {selectedTask && (
                    <div
                      className="mt-3 rounded-xl border p-3"
                      style={{
                        borderColor: C.border,
                        background: 'var(--ui-surface-raised)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs" style={{ color: C.muted }}>
                          Selected task progress
                        </span>
                        <span
                          className="rounded-full px-2.5 py-1 text-[10px] font-bold"
                          style={{
                            background: 'var(--ui-accent-soft)',
                            color: C.purple,
                          }}
                        >
                          {selectedTask.status}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-sm font-semibold">
                        {selectedTask.title}
                      </p>
                    </div>
                  )}
                </div>

                {/* Current progress */}
                <div>
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold" style={{ color: C.lilac }}>
                      {analysisToken
                        ? manualProgressMode ? 'Manual completion estimate' : 'Estimated completion'
                        : 'Current completion'}
                    </span>

                    <span
                      className="rounded-lg px-3 py-1.5 text-sm font-bold tabular-nums"
                      style={{
                        color: 'var(--ui-text)',
                        background: 'var(--ui-surface-raised)',
                      }}
                    >
                      {progressPct}%
                    </span>
                  </div>

                  <div
                    role="progressbar"
                    aria-label="Current task completion"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={progressPct}
                    className="h-2 overflow-hidden rounded-full"
                    style={{ background: 'var(--ui-border)' }}
                  >
                    <div
                      className="h-full rounded-full transition-[width]"
                      style={{
                        width: `${progressPct}%`,
                        background: 'var(--ui-accent)',
                      }}
                    />
                  </div>
                </div>

                {/* Blocker */}
                <div
                  className="rounded-xl border p-4"
                  style={{
                    borderColor: isBlocked
                      ? 'var(--ui-danger-border)'
                      : C.border,
                    background: isBlocked
                      ? 'var(--ui-danger-bg)'
                      : 'var(--ui-surface-raised)',
                  }}
                >
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={isBlocked}
                      onChange={(event) => {
                        setIsBlocked(event.target.checked);
                        setErrorMsg(null);
                      }}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-forest-600"
                    />

                    <span className="flex-1">
                      <span
                        className="flex items-center gap-2 text-sm font-semibold"
                        style={{ color: isBlocked ? 'var(--ui-danger)' : C.lilac }}
                      >
                        <IconAlertOctagon size={16} />
                        This task is blocked
                      </span>
                      <span
                        className="mt-1 block text-xs leading-5"
                        style={{ color: C.muted }}
                      >
                        Let your team know if something is preventing progress.
                      </span>
                    </span>
                  </label>

                  {isBlocked && (
                    <div className="mt-4">
                      <label
                        htmlFor="blocker-notes"
                        className="mb-2 block text-xs font-semibold"
                        style={{ color: 'var(--ui-danger)' }}
                      >
                        Describe the blocker *
                      </label>
                      <textarea
                        id="blocker-notes"
                        required
                        rows={3}
                        placeholder="What are you waiting on? Is there a dependency or decision needed?"
                        value={blockerNotes}
                        onChange={(event) => setBlockerNotes(event.target.value)}
                        className="w-full resize-y rounded-xl border px-4 py-3 text-sm outline-none transition focus:ring-2 focus:ring-forest-500"
                        style={{
                          borderColor: 'var(--ui-danger-border)',
                          background: C.panel2,
                          color: C.white,
                        }}
                      />
                    </div>
                  )}
                </div>

                {/* Accomplishments */}
                <div>
                  <label
                    htmlFor="update-notes"
                    className="mb-2 flex items-center gap-2 text-xs font-semibold"
                    style={{ color: C.lilac }}
                  >
                    <IconMessageSquare size={14} />
                    Accomplishments & next steps
                  </label>

                  <textarea
                    id="update-notes"
                    rows={4}
                    required
                    minLength={5}
                    placeholder="What did you accomplish today? What will you work on next?"
                    value={updateNotes}
                    onChange={(event) => {
                      setUpdateNotes(event.target.value);
                      setSuccessMsg(null);
                      setSubmittedAgendaDrift(null);
                      setAgendaDriftNote(null);
                      setAnalysisToken(null);
                      setManualProgressMode(false);
                      setProgressAnalysis(null);
                      setSignals([]);
                      setRemovedSignals([]);
                      setProgressPct(
                        myTasks.find((task) => task.id === selectedTaskId)?.progress_pct ?? 0,
                      );
                    }}
                    className="w-full resize-y rounded-xl border px-4 py-3 text-sm leading-6 outline-none transition focus:ring-2 focus:ring-forest-500"
                    style={{
                      borderColor: C.border,
                      background: C.panel2,
                      color: C.white,
                    }}
                  />
                  <p
                    className="mt-2 text-[10px]"
                    style={{ color: C.muted }}
                  >
                    Include the work completed against this task and any remaining work.
                  </p>
                  <div className="mt-4">
                    <label
                      htmlFor="github-commit-url"
                      className="mb-2 block text-xs font-semibold"
                      style={{ color: C.lilac }}
                    >
                      GitHub commit URL (optional)
                    </label>
                    <input
                      id="github-commit-url"
                      type="url"
                      maxLength={2048}
                      placeholder="https://github.com/owner/repository/commit/abc1234"
                      value={githubCommitUrl}
                      onChange={(event) => {
                        setGithubCommitUrl(event.target.value);
                        setErrorMsg(null);
                      }}
                      className="w-full rounded-xl border px-4 py-3 text-sm outline-none transition focus:ring-2 focus:ring-forest-500"
                      style={{
                        borderColor: C.border,
                        background: C.panel2,
                        color: C.white,
                      }}
                    />
                    <p className="mt-2 text-[10px]" style={{ color: C.muted }}>
                      Enter the direct GitHub commit page; owner and repository names can be any valid GitHub names. Leave blank for work that does not require a commit, and explain that in your update notes.
                    </p>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleAnalyzeProgress()}
                      disabled={
                        isAnalyzingProgress ||
                        isSubmitting ||
                        !selectedTaskId ||
                        updateNotes.trim().length < 5
                      }
                      className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition hover:bg-[var(--ui-accent-soft)] disabled:cursor-not-allowed disabled:opacity-50"
                      style={{
                        borderColor: C.border,
                        background: 'var(--ui-surface)',
                        color: 'var(--ui-text)',
                      }}
                    >
                      {isAnalyzingProgress ? (
                        <IconSpinner size={14} className="animate-spin" />
                      ) : (
                        <IconChartNoAxesCombined size={14} />
                      )}
                      {isAnalyzingProgress ? 'Analyzing update...' : 'Analyze update'}
                    </button>
                    {progressAnalysis && (
                      <p
                        role={progressAnalysisError ? 'alert' : 'status'}
                        className="min-w-0 flex-1 text-xs leading-5"
                        style={{
                          color: progressAnalysisError
                            ? 'var(--ui-danger)'
                            : C.muted,
                        }}
                      >
                        {progressAnalysis}
                      </p>
                    )}
                  </div>

                  {manualProgressMode && (
                    <div className="mt-4 rounded-xl border p-3" style={{ borderColor: C.border }}>
                      <label
                        htmlFor="manual-progress"
                        className="block text-xs font-semibold"
                        style={{ color: C.lilac }}
                      >
                        Set progress from completed deliverables
                      </label>
                      <input
                        id="manual-progress"
                        type="range"
                        min={selectedTask?.progress_pct ?? 0}
                        max={100}
                        value={progressPct}
                        onChange={(event) => {
                          setProgressPct(Number(event.target.value));
                          setAnalysisToken(null);
                        }}
                        className="mt-3 w-full accent-violet-500"
                      />
                      <div className="mt-2 flex items-center justify-between gap-3">
                        <p className="text-xs leading-5" style={{ color: C.muted }}>
                          AI is unavailable. Choose a value; it will be saved only when you submit.
                        </p>
                        <button
                          type="button"
                          disabled={isAnalyzingProgress || isSubmitting}
                          onClick={() => void handleAnalyzeProgress(progressPct)}
                          className="shrink-0 rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-50"
                          style={{ borderColor: C.border, color: C.purple }}
                        >
                          Apply manual progress
                        </button>
                      </div>
                    </div>
                  )}

                  {signals.length > 0 && (
                    <div
                      className="mt-3 rounded-xl border p-3"
                      style={{ borderColor: C.border }}
                    >
                      <p className="text-xs font-semibold" style={{ color: C.white }}>
                        What the AI read in your update
                      </p>
                      <p className="mt-0.5 text-[11px] leading-5" style={{ color: C.muted }}>
                        Remove anything that is wrong before submitting. Blockers, dependencies and
                        new scope are sent to your manager to confirm; nothing changes until they do.
                      </p>
                      <ul className="mt-2 space-y-1.5">
                        {signals.map((signal) => {
                          const removed = removedSignals.includes(signal.index);
                          return (
                            <li
                              key={signal.index}
                              className="flex items-start justify-between gap-3 text-xs leading-5"
                              style={{ color: C.muted, opacity: removed ? 0.45 : 1 }}
                            >
                              <span className={removed ? 'line-through' : ''}>
                                <span className="font-semibold" style={{ color: C.white }}>
                                  {SIGNAL_LABELS[signal.kind]}
                                  {signal.related_task_title ? ` (${signal.related_task_title})` : ''}
                                  {signal.effort_share != null
                                    ? ` · about ${Math.round(signal.effort_share * 100)}% of effort`
                                    : ''}
                                  :
                                </span>{' '}
                                “{signal.evidence}”
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setRemovedSignals((current) =>
                                    removed
                                      ? current.filter((i) => i !== signal.index)
                                      : [...current, signal.index],
                                  )
                                }
                                className="shrink-0 text-[11px] font-semibold underline"
                                style={{ color: C.muted }}
                              >
                                {removed ? 'Undo' : 'Remove'}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Submit button */}
                <div
                  className="border-t pt-5"
                  style={{ borderColor: C.border }}
                >
                  {!analysisToken && (
                    <p className="mb-3 text-xs leading-5" style={{ color: C.muted }}>
                      Click Analyze update, then Submit daily update. Analyzing alone
                      does not save the report.
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={
                      isSubmitting || isAnalyzingProgress || !selectedTaskId || !analysisToken
                    }
                    className="flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-sm font-bold text-white transition hover:-translate-y-0.5 hover:shadow-lg disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:min-w-52"
                    style={{
                      background: 'var(--ui-accent)',
                      boxShadow: 'var(--shadow-subtle)',
                    }}
                  >
                    {isSubmitting ? (
                      <IconSpinner size={17} className="animate-spin" />
                    ) : (
                      <IconSend size={16} />
                    )}
                    {isSubmitting
                      ? 'Submitting and refreshing...'
                      : 'Submit daily update'}
                    {!isSubmitting && <IconArrowUpRight size={16} />}
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* Right sidebar */}
          <aside className="space-y-6">
            <section
              className="rounded-2xl border p-5 sm:p-6"
              style={{
                borderColor: C.border,
                background: C.panel,
              }}
            >
              <div className="mb-5 flex items-center gap-3">
                <div
                  className="rounded-xl p-2.5"
                  style={{
                    background: 'var(--ui-accent-soft)',
                    color: C.purple,
                  }}
                >
                  <IconTarget size={19} />
                </div>
                <div>
                  <h2 className="text-sm font-bold">Task snapshot</h2>
                  <p className="mt-1 text-xs" style={{ color: C.muted }}>
                    Your selected task
                  </p>
                </div>
              </div>

              {selectedTask ? (
                <>
                  <p className="text-sm font-semibold leading-6">
                    {selectedTask.title}
                  </p>

                  <div className="mt-5 flex items-end justify-between">
                    <span className="text-xs" style={{ color: C.muted }}>
                      Reported completion
                    </span>
                    <span
                      className="text-xl font-bold"
                      style={{ color: 'var(--ui-text)' }}
                    >
                      {progressPct}%
                    </span>
                  </div>

                  <div
                    className="mt-3 h-2 overflow-hidden rounded-full"
                    style={{ background: 'var(--ui-border)' }}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${progressPct}%`,
                        background: 'var(--ui-accent)',
                      }}
                    />
                  </div>

                  <div
                    className="mt-5 flex items-center gap-2 rounded-xl border p-3 text-xs"
                    style={{
                      borderColor: isBlocked
                        ? 'var(--ui-danger-border)'
                        : 'var(--ui-success-border)',
                      background: isBlocked
                        ? 'var(--ui-danger-bg)'
                        : 'var(--ui-success-bg)',
                      color: isBlocked ? 'var(--ui-danger)' : 'var(--ui-success)',
                    }}
                  >
                    {isBlocked ? (
                      <IconAlertOctagon size={16} />
                    ) : (
                      <IconCheckCircle2 size={16} />
                    )}
                    {isBlocked
                      ? 'Blocker reported for this update'
                      : 'No blocker reported for this update'}
                  </div>
                </>
              ) : (
                <p className="text-sm leading-6" style={{ color: C.muted }}>
                  Select an assigned task to view its progress snapshot.
                </p>
              )}
            </section>

            {/* Update history */}
            <section
              className="overflow-hidden rounded-2xl border"
              style={{
                borderColor: C.border,
                background: C.panel,
              }}
            >
              <div
                className="flex items-center justify-between border-b px-5 py-4"
                style={{ borderColor: C.border }}
              >
                <div className="flex items-center gap-2.5">
                  <IconCalendar size={17} style={{ color: C.purple }} />
                  <h2 className="text-sm font-bold">Recent updates</h2>
                </div>

                <span
                  className="rounded-full px-2.5 py-1 text-[10px] font-bold"
                  style={{
                    background: 'var(--ui-accent-soft)',
                    color: C.purple,
                  }}
                >
                  {updates.length}
                </span>
              </div>

              {isLoading ? (
                <div
                  className="flex justify-center p-8"
                  style={{ color: C.muted }}
                >
                  <IconSpinner size={22} className="animate-spin" />
                </div>
              ) : updates.length === 0 ? (
                <div className="px-5 py-10 text-center">
                  <div
                    className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl"
                    style={{
                      background: 'var(--ui-accent-soft)',
                      color: C.purple,
                    }}
                  >
                    <IconCalendar size={22} />
                  </div>
                  <p className="text-sm font-semibold">No updates yet</p>
                  <p
                    className="mx-auto mt-2 max-w-xs text-xs leading-5"
                    style={{ color: C.muted }}
                  >
                    Your submitted daily updates will appear here.
                  </p>
                </div>
              ) : (
                <div className="max-h-[520px] divide-y overflow-y-auto">
                  {updates.map((update) => (
                    <article
                      key={update.id}
                      className="p-4 transition hover:bg-white/[0.025]"
                      style={{ borderColor: C.border }}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-bold">
                            Task #{update.task_id}
                          </p>
                          <div
                            className="mt-1.5 flex items-center gap-1.5 text-[10px]"
                            style={{ color: C.muted }}
                          >
                            <IconClock size={11} />
                            {formatDate(update.date)}
                          </div>
                        </div>

                        <span
                          className="shrink-0 rounded-lg px-2 py-1 text-xs font-bold"
                          style={{
                            background: 'var(--ui-accent-soft)',
                            color: C.purple,
                          }}
                        >
                          {update.progress_pct}%
                        </span>
                      </div>

                      <div
                        className="mt-3 h-1.5 overflow-hidden rounded-full"
                        style={{ background: 'var(--ui-border)' }}
                      >
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, Math.max(0, update.progress_pct))}%`,
                            background: 'var(--ui-accent)',
                          }}
                        />
                      </div>

                      {update.is_blocked && (
                        <div
                          className="mt-3 rounded-lg border p-2.5"
                          style={{
                            borderColor: 'var(--ui-danger-border)',
                            background: 'var(--ui-danger-bg)',
                          }}
                        >
                          <div
                            className="flex items-center gap-1.5 text-[10px] font-bold"
                            style={{ color: 'var(--ui-danger)' }}
                          >
                            <IconAlertOctagon size={12} />
                            BLOCKED
                          </div>

                          {update.blocker_notes && (
                            <p
                              className="mt-1.5 text-xs leading-5"
                              style={{ color: 'var(--ui-danger)' }}
                            >
                              {update.blocker_notes}
                            </p>
                          )}
                        </div>
                      )}

                      {update.update_notes && (
                        <p
                          className="mt-3 whitespace-pre-wrap break-words text-xs leading-5"
                          style={{ color: C.muted }}
                        >
                          {update.update_notes}
                        </p>
                      )}
                      {update.github_commit_url && (
                        <a
                          href={update.github_commit_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold underline"
                          style={{ color: C.purple }}
                        >
                          View GitHub commit
                          <IconArrowUpRight size={13} />
                        </a>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Helpful reminder */}
            <section
              className="rounded-2xl border p-4"
              style={{
                borderColor: C.border,
                background: 'var(--ui-surface-raised)',
              }}
            >
              <div className="flex items-start gap-3">
                <IconInfo
                  size={17}
                  className="mt-0.5 shrink-0"
                  style={{ color: C.purple }}
                />
                <div>
                  <p className="text-xs font-bold">A useful daily update</p>
                  <p
                    className="mt-1.5 text-xs leading-5"
                    style={{ color: C.muted }}
                  >
                    Include what changed, what's next, and whether you need
                    help. A clear blocker makes it easier for teammates to
                    support you.
                  </p>
                </div>
              </div>
            </section>
          </aside>
        </div>

        <footer
          className="flex flex-col gap-2 border-t pt-5 text-[10px] sm:flex-row sm:items-center sm:justify-between"
          style={{ borderColor: C.border, color: C.muted }}
        >
          <span className="flex items-center gap-2">
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ background: 'var(--ui-success)' }}
            />
            WorkPilot workforce intelligence
          </span>
          <span>
            Progress visibility · Blocker awareness · Team alignment
          </span>
        </footer>
      </div>
    </div>
  );
};
