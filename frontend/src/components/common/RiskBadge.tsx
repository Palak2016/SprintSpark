import React from 'react';
import { IconAlertOctagon, IconAlertTriangle, IconCheckCircle2, IconHelpCircle } from '../../icons';

interface RiskBadgeProps {
  level?: 'LOW' | 'MEDIUM' | 'HIGH' | 'INSUFFICIENT_DATA';
  score?: number;
  size?: 'sm' | 'md' | 'lg';
  showIcon?: boolean;
}

const configs = {
  LOW: {
    style:
      'border-[var(--ui-success-border)] bg-[var(--ui-success-bg)] text-[var(--ui-success)]',
    icon: IconCheckCircle2,
    label: 'On Track / Low Risk',
  },
  MEDIUM: {
    style:
      'border-[var(--ui-warning-border)] bg-[var(--ui-warning-bg)] text-[var(--ui-warning)]',
    icon: IconAlertTriangle,
    label: 'Attention / Medium Risk',
  },
  HIGH: {
    style:
      'border-[var(--ui-danger-border)] bg-[var(--ui-danger-bg)] text-[var(--ui-danger)]',
    icon: IconAlertOctagon,
    label: 'Critical / High Risk',
  },
  INSUFFICIENT_DATA: {
    style:
      'border-[var(--ui-border-strong)] bg-[var(--ui-surface-raised)] text-[var(--ui-muted)]',
    icon: IconHelpCircle,
    label: 'Insufficient Data',
  },
} as const;

const sizeClasses = {
  sm: 'px-2 py-1 text-[11px] gap-1.5',
  md: 'px-2.5 py-1 text-xs gap-1.5',
  lg: 'px-3 py-1.5 text-sm gap-2',
} as const;

export const RiskBadge: React.FC<RiskBadgeProps> = ({
  level = 'LOW',
  score,
  size = 'md',
  showIcon = true,
}) => {
  const current = configs[level];
  const Icon = current.icon;

  return (
    <span
      role="status"
      className={[
        'inline-flex items-center whitespace-nowrap rounded-md border font-medium transition-colors',
        current.style,
        sizeClasses[size],
      ].join(' ')}
    >
      {showIcon && (
        <Icon
          className={size === 'lg' ? 'h-4 w-4 shrink-0' : 'h-3.5 w-3.5 shrink-0'}
          strokeWidth={1.75}
          aria-hidden="true"
        />
      )}

      <span>{current.label}</span>

      {score !== undefined && level !== 'INSUFFICIENT_DATA' && (
        <span className="font-mono text-[0.9em] tabular-nums opacity-85">
          {score}/100
        </span>
      )}
    </span>
  );
};
