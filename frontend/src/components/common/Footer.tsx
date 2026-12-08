import React from 'react';
import { Link } from 'react-router-dom';
import { Logo } from './Logo';
import {
  IconActivity,
  IconArrowRight,
  IconArrowUpRight,
  IconLockKeyhole,
  IconShieldCheck,
} from '../../icons';

export const Footer: React.FC = () => {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="border-t border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-muted)]">
      <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-16">
        <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-4">
            <Link
              to="/"
              aria-label="WorkPilot AI home"
              className="inline-flex rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--ui-accent)]"
            >
              <Logo size="sm" />
            </Link>

            <p className="max-w-sm text-sm leading-6 text-[var(--ui-muted)]">
              Connect task progress, team capacity, and explainable risk
              intelligence in one workspace built for delivery teams.
            </p>

            <div className="flex items-start gap-2.5">
              <IconShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ui-muted)]" strokeWidth={1.75} />
              <div>
                <p className="text-xs font-medium text-[var(--ui-text)]">
                  Human-in-the-loop decisions
                </p>
                <p className="text-xs text-[var(--ui-subtle)]">
                  Managers review before changes apply
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-1 text-xs text-[var(--ui-subtle)]">
              <span className="inline-flex items-center gap-1.5">
                <IconLockKeyhole className="h-3.5 w-3.5" strokeWidth={1.75} />
                Role-aware access
              </span>

              <span className="inline-flex items-center gap-1.5">
                <IconActivity className="h-3.5 w-3.5" strokeWidth={1.75} />
                Explainable signals
              </span>
            </div>
          </div>

          <div className="lg:col-span-2">
            <h3 className="mb-4 text-xs font-medium text-[var(--ui-text)]">
              Product
            </h3>

            <ul className="space-y-2.5 text-sm">
              <li>
                <a
                  href="/#preview"
                  className="inline-flex items-center gap-1 text-[var(--ui-muted)] transition-colors hover:text-[var(--ui-text)]"
                >
                  Workspace Overview
                </a>
              </li>

              <li>
                <a
                  href="/#features"
                  className="inline-flex items-center gap-1 text-[var(--ui-muted)] transition-colors hover:text-[var(--ui-text)]"
                >
                  Platform Features
                </a>
              </li>

              <li>
                <a
                  href="/#preview"
                  className="text-[var(--ui-muted)] transition-colors hover:text-[var(--ui-text)]"
                >
                  Risk Intelligence
                </a>
              </li>

              <li>
                <a
                  href="/#preview"
                  className="text-[var(--ui-muted)] transition-colors hover:text-[var(--ui-text)]"
                >
                  AI Recovery Planner
                </a>
              </li>

              <li>
                <a
                  href="/#preview"
                  className="text-[var(--ui-muted)] transition-colors hover:text-[var(--ui-text)]"
                >
                  Team Capacity
                </a>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-3">
            <h3 className="mb-4 text-xs font-medium text-[var(--ui-text)]">
              Governance
            </h3>

            <ul className="space-y-2.5 text-sm">
              <li>
                <a
                  href="/#security"
                  className="text-[var(--ui-muted)] transition-colors hover:text-[var(--ui-text)]"
                >
                  Security & RBAC
                </a>
              </li>

              <li>
                <a
                  href="/#security"
                  className="text-[var(--ui-muted)] transition-colors hover:text-[var(--ui-text)]"
                >
                  Responsible AI
                </a>
              </li>

              <li>
                <a
                  href="/#security"
                  className="text-[var(--ui-muted)] transition-colors hover:text-[var(--ui-text)]"
                >
                  Human Approval
                </a>
              </li>

              <li>
                <a
                  href="/#faq"
                  className="text-[var(--ui-muted)] transition-colors hover:text-[var(--ui-text)]"
                >
                  Frequently Asked Questions
                </a>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-3">
            <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-raised)] p-5">
              <h3 className="text-base font-medium text-[var(--ui-text)]">
                Ready to move forward
              </h3>

              <p className="mt-1.5 text-sm leading-6 text-[var(--ui-muted)]">
                Bring your projects and delivery decisions into one place.
              </p>

              <div className="mt-4 flex flex-col gap-2.5">
                <Link
                  to="/signup"
                  className="ui-btn-primary h-10 px-4"
                >
                  Get started
                  <IconArrowRight className="h-4 w-4" strokeWidth={1.75} />
                </Link>

                <Link
                  to="/login"
                  className="ui-btn-secondary h-10 px-4"
                >
                  Sign in to workspace
                  <IconArrowUpRight className="h-4 w-4" strokeWidth={1.75} />
                </Link>
              </div>
            </div>
          </div>
        </div>

        <div className="my-10 h-px bg-[var(--ui-border)]" />

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1 text-center sm:text-left">
            <p className="text-xs text-[var(--ui-muted)]">
              © {currentYear}{' '}
              <span className="font-medium text-[var(--ui-text)]">
                WorkPilot AI
              </span>
              . All rights reserved.
            </p>

            <p className="text-xs text-[var(--ui-subtle)]">
              Built for accountable project delivery with human-controlled AI.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs sm:justify-end">
            <a
              href="/privacy"
              className="text-[var(--ui-muted)] transition-colors hover:text-[var(--ui-text)]"
            >
              Privacy Policy
            </a>

            <a
              href="/terms"
              className="text-[var(--ui-muted)] transition-colors hover:text-[var(--ui-text)]"
            >
              Terms of Service
            </a>

            <span className="font-mono text-xs text-[var(--ui-subtle)]">
              Human-in-the-loop
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
