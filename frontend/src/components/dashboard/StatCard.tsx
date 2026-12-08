import React from 'react';
import { IconDashboardArrowUpRight } from '../../icons';
import type { IconType } from '../../icons';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: IconType;
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'forest';
  action?: {
    label: string;
    onClick: () => void;
  };
}

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  subtitle,
  icon: Icon,
  variant = 'default',
  action,
}) => {
  const iconTone = {
    default: 'text-[var(--ui-muted)]',
    forest: 'text-[var(--ui-accent)]',
    success: 'text-[var(--ui-success)]',
    warning: 'text-[var(--ui-warning)]',
    danger: 'text-[var(--ui-danger)]',
  }[variant];

  return (
    <div className="flex min-h-36 flex-col justify-between rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-5 text-[var(--ui-text)] shadow-[var(--shadow-card)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[var(--ui-muted)]">{title}</p>
          <p className="mt-2.5 break-words text-3xl font-medium tracking-tight tabular-nums text-[var(--ui-text)]">
            {value}
          </p>
        </div>

        <Icon className={`h-4 w-4 shrink-0 ${iconTone}`} strokeWidth={1.75} aria-hidden="true" />
      </div>

      {(subtitle || action) && (
        <div className="mt-4 flex min-h-8 flex-wrap items-center justify-between gap-3 border-t border-[var(--ui-border)] pt-3">
          {subtitle && (
            <span className="min-w-0 text-xs leading-5 text-[var(--ui-subtle)]">{subtitle}</span>
          )}

          {action && (
            <button
              type="button"
              onClick={action.onClick}
              className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[var(--ui-accent)] transition-colors hover:bg-[var(--ui-accent-soft)] focus-visible:outline-2 focus-visible:outline-[var(--ui-accent)]"
            >
              {action.label}
              <IconDashboardArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default StatCard;
