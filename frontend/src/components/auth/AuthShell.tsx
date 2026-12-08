import React from 'react';
import { Link } from 'react-router-dom';
import { IconError } from '../../icons';
import { Logo } from '../common/Logo';

/*
 * Shared layout for the sign-in and sign-up pages.
 *
 * Large screens: a WorkPilot panel on the left (content supplied by each
 * page through `aside`) and the form on the right.
 * Small screens: the panel is hidden and the logo sits above the form.
 */

interface AuthShellProps {
  aside: React.ReactNode;
  headerAction: React.ReactNode;
  children: React.ReactNode;
  formWidthClass?: string;
}

export const AuthShell: React.FC<AuthShellProps> = ({
  aside,
  headerAction,
  children,
  formWidthClass = 'max-w-[400px]',
}) => (
  <div className="min-h-screen bg-[var(--ui-canvas)] text-[var(--ui-text)] lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
    <aside className="hidden border-r border-[var(--ui-border)] bg-[var(--ui-surface)] lg:flex lg:min-h-screen lg:flex-col lg:px-12 lg:py-10 xl:px-16">
      <Link
        to="/"
        aria-label="WorkPilot AI home"
        className="w-fit rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--ui-accent)]"
      >
        <Logo size="md" />
      </Link>

      <div className="flex flex-1 flex-col justify-center py-12">
        {aside}
      </div>

      <p className="text-xs leading-5 text-[var(--ui-subtle)]">
        Managers and employees each get a workspace built for their role.
      </p>
    </aside>

    <main className="auth-form flex min-h-screen flex-col px-5 py-6 sm:px-8 lg:px-12 lg:py-10">
      <header className="flex items-center justify-between gap-4">
        <Link
          to="/"
          aria-label="WorkPilot AI home"
          className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--ui-accent)] lg:invisible"
        >
          <Logo size="sm" />
        </Link>

        <div className="text-right text-xs text-[var(--ui-muted)]">
          {headerAction}
        </div>
      </header>

      <div className="flex flex-1 items-center justify-center py-10">
        <section
          className={`w-full rounded-2xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] p-6 shadow-[var(--shadow-card)] sm:p-7 ${formWidthClass}`}
        >
          {children}
        </section>
      </div>

      <footer className="text-center">
        <Link
          to="/"
          className="rounded text-xs text-[var(--ui-subtle)] transition-colors hover:text-[var(--ui-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ui-accent)]"
        >
          Back to home
        </Link>
      </footer>
    </main>
  </div>
);

export const authLabelClass = 'ui-label mb-1.5';

export const authInputClass = 'ui-input h-11 px-3.5';

export const authPrimaryButtonClass =
  'ui-btn-primary h-11 w-full px-4 disabled:cursor-not-allowed disabled:opacity-60';

export const authTextLinkClass =
  'rounded font-medium text-[var(--ui-accent)] transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ui-accent)]';

export const authIconClass =
  'pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ui-subtle)]';

export const AuthError: React.FC<{ message: string }> = ({ message }) => (
  <div
    role="alert"
    className="flex items-start gap-3 rounded-xl border border-[var(--ui-danger-border)] bg-[var(--ui-danger-bg)] p-3.5 text-sm leading-5 text-[var(--ui-danger)]"
  >
    <IconError className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
    <span>{message}</span>
  </div>
);

export default AuthShell;
