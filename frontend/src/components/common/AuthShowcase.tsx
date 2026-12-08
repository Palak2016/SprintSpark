import React from 'react';
import { Logo } from './Logo';
import { IconActivity, IconCheckCircle2, IconShieldCheck } from '../../icons';

interface AuthShowcaseProps {
  mode: 'signin' | 'signup';
}

export const AuthShowcase: React.FC<AuthShowcaseProps> = ({ mode }) => {
  const isSignup = mode === 'signup';

  return (
    <aside
      className={`hidden flex-col overflow-hidden rounded-2xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-text)] shadow-[var(--shadow-card)] lg:flex ${
        isSignup
          ? 'min-h-0 p-6 lg:static xl:p-8'
          : 'min-h-160 p-8 lg:sticky lg:top-6 xl:p-10'
      }`}
    >
      <div className="flex items-center justify-between gap-4">
        <Logo size="sm" />
        <span className="rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface-raised)] px-2.5 py-1 text-xs font-medium text-[var(--ui-muted)]">
          Work management suite
        </span>
      </div>

      <div className={`max-w-lg ${isSignup ? 'mt-8' : 'mt-16'}`}>
        <div className="mb-4 inline-flex items-center gap-2 rounded-md border border-[var(--ui-accent-border)] bg-[var(--ui-accent-soft)] px-2.5 py-1 text-xs font-medium text-[var(--ui-accent)]">
          <IconActivity className="h-3.5 w-3.5" strokeWidth={1.75} />
          Projects, people, progress
        </div>
        <h2
          className={`${
            isSignup ? 'text-3xl' : 'text-3xl xl:text-4xl'
          } font-medium leading-[1.15] tracking-[-0.02em] text-[var(--ui-text)]`}
        >
          {isSignup
            ? 'Give your team a clearer way to move work forward'
            : 'Continue where your team left off'}
        </h2>
        <p className={`max-w-md text-sm text-[var(--ui-muted)] ${isSignup ? 'mt-3 leading-6' : 'mt-4 leading-6'}`}>
          Keep delivery signals, team updates, and manager-approved decisions connected in one workspace.
        </p>
      </div>

      <div
        className={`rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-raised)] ${
          isSignup ? 'mt-6 p-4' : 'mt-10 p-5'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="font-mono text-xs text-[var(--ui-subtle)]">
              Workspace snapshot
            </p>
            <p className="mt-1 text-sm font-medium text-[var(--ui-text)]">
              Delivery at a glance
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--ui-success-border)] bg-[var(--ui-success-bg)] px-2.5 py-1 text-xs font-medium text-[var(--ui-success)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--ui-success)]" />
            In sync
          </span>
        </div>

        <div className={`grid grid-cols-3 gap-3 ${isSignup ? 'mt-3' : 'mt-4'}`}>
          {[
            { label: 'Projects', value: 'One view' },
            { label: 'People', value: 'Aligned' },
            { label: 'Decisions', value: 'Visible' },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] p-3"
            >
              <p className="text-xs text-[var(--ui-subtle)]">{item.label}</p>
              <p className="mt-1.5 text-xs font-medium text-[var(--ui-accent)]">{item.value}</p>
            </div>
          ))}
        </div>

        <div className={`space-y-2.5 ${isSignup ? 'mt-3' : 'mt-4'}`}>
          <div className="h-1.5 overflow-hidden rounded-full bg-[var(--ui-border)]">
            <div className="h-full w-[72%] rounded-full bg-[var(--ui-accent-strong)]" />
          </div>
          <div className="flex items-center justify-between text-xs text-[var(--ui-muted)]">
            <span>Progress stays visible</span>
            <span>Human-led</span>
          </div>
        </div>
      </div>

      <div
        className={`mt-auto flex items-center gap-2 border-t border-[var(--ui-border)] text-xs text-[var(--ui-muted)] ${
          isSignup ? 'pt-4' : 'pt-6'
        }`}
      >
        <IconShieldCheck className="h-4 w-4 shrink-0 text-[var(--ui-accent)]" strokeWidth={1.75} />
        <span>Clear access controls and decisions that stay with your team.</span>
        <IconCheckCircle2 className="ml-auto h-4 w-4 shrink-0 text-[var(--ui-success)]" strokeWidth={1.75} />
      </div>
    </aside>
  );
};

export default AuthShowcase;
