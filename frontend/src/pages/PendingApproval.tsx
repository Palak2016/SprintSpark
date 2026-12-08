import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { IconCheck, IconClock, IconLogOut, IconSpinner, IconXCircle } from '../icons';
import { Logo } from '../components/common/Logo';
import { useAuth } from '../context/AuthContext';

/** Shown to signed-in users whose company membership is not yet approved
 * (or was rejected). The backend blocks all business endpoints for them. */
export const PendingApproval: React.FC = () => {
  const navigate = useNavigate();
  const { user, isApproved, workspaces, homePath, refreshUser, logout } = useAuth();
  const [checking, setChecking] = useState(false);

  if (!user) return <Navigate to="/login" replace />;
  if (isApproved && workspaces.length > 0) return <Navigate to={homePath} replace />;

  const rejected = user.approval_status === 'REJECTED';
  const deactivated = user.approval_status === 'DEACTIVATED';
  const unlinked = isApproved;

  const check = async () => {
    setChecking(true);
    await refreshUser();
    setChecking(false);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--ui-canvas)] p-4 text-[var(--ui-text)]">
      <section className="w-full max-w-md rounded-2xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] p-6 shadow-[var(--shadow-card)]">
        <Logo size="sm" />
        <div className="mt-6 flex items-center gap-3">
          {rejected || unlinked || deactivated ? (
            <IconXCircle className="h-5 w-5 shrink-0 text-[var(--ui-danger)]" strokeWidth={1.75} />
          ) : (
            <IconClock className="h-5 w-5 shrink-0 text-[var(--ui-warning)]" strokeWidth={1.75} />
          )}
          <h1 className="text-lg font-medium text-[var(--ui-text)]">
            {unlinked
              ? 'No workspace available'
              : deactivated
                ? 'Account deactivated'
                : rejected
                  ? 'Membership not approved'
                  : 'Waiting for approval'}
          </h1>
        </div>
        <p className="mt-3 text-sm leading-6 text-[var(--ui-muted)]">
          {unlinked
            ? 'Your account has no workspace yet: it is not a Company Admin and has no project role. Ask your Company Admin to give you Manager or Employee access, then check again.'
            : deactivated
              ? `Your account for ${user.company_name ?? 'this company'} has been deactivated by its Company Admin. Contact them if you need access again.`
              : rejected
                ? `Your request to join ${user.company_name ?? 'this company'} was not approved by its Company Admin. Contact them if you think this is a mistake.`
                : `Your account for ${user.company_name ?? 'your company'} has been created. Its Company Admin needs to approve it before you can use WorkPilot.`}
        </p>
        <div className="mt-6 flex gap-2.5">
          {!rejected && !deactivated && (
            <button
              type="button"
              onClick={() => void check()}
              disabled={checking}
              className="ui-btn-primary h-10 flex-1 px-4 disabled:opacity-60"
            >
              {checking ? (
                <IconSpinner className="h-4 w-4 animate-spin" strokeWidth={1.75} />
              ) : (
                <IconCheck className="h-4 w-4" strokeWidth={1.75} />
              )}
              Check again
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              logout();
              navigate('/login', { replace: true });
            }}
            className="ui-btn-secondary h-10 flex-1 px-4"
          >
            <IconLogOut className="h-4 w-4" strokeWidth={1.75} />
            Sign out
          </button>
        </div>
      </section>
    </div>
  );
};

export default PendingApproval;
