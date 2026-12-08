import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  IconAdminNavActivity,
  IconAdminNavBarChart3,
  IconAdminNavBuilding2,
  IconAdminNavKeyRound,
  IconAdminNavLayoutDashboard,
  IconAdminNavMail,
  IconAdminNavSettings,
  IconAdminNavUserCheck,
  IconAdminNavUsersRound,
} from '../../icons';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import { AdministeredCompany } from '../../types';
import { adminPath } from '../../utils/workspace';
import { DashboardLayout } from '../dashboard/DashboardLayout';
import { NavItem } from '../dashboard/Sidebar';

export interface AdminConsoleContext {
  companies: AdministeredCompany[];
  refreshCompanies: () => Promise<void>;
}

/**
 * Admin console (Company Admins only).
 *
 * Uses the same shell, theme and account menu as the Manager and Employee
 * workspaces, with its own navigation. The company is part of the URL; only
 * companies the server lists as administered by this user are allowed, and
 * every API call is authorized again by the backend for that company.
 */
export const AdminLayout: React.FC = () => {
  const { refreshUser, homePath } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [companies, setCompanies] = useState<AdministeredCompany[]>([]);
  const [loaded, setLoaded] = useState(false);

  const currentId = useMemo(() => {
    const match = location.pathname.match(/^\/admin\/(\d+)/);
    return match ? Number(match[1]) : null;
  }, [location.pathname]);

  const refreshCompanies = useCallback(async () => {
    try {
      setCompanies(await api.getAdministeredCompanies());
    } catch (err) {
      console.error('Failed to load administered companies:', err);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refreshCompanies();
  }, [refreshCompanies, location.pathname]);

  useEffect(() => {
    const onFocus = () => void refreshCompanies();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshCompanies]);

  const allowed = companies.some((company) => company.id === currentId);

  useEffect(() => {
    if (loaded && currentId !== null && !allowed) {
      void refreshUser();
    }
  }, [loaded, currentId, allowed, refreshUser]);

  if (loaded && currentId !== null && !allowed) {
    const fallback = companies[0];
    return <Navigate to={fallback ? adminPath(fallback.id) : homePath} replace />;
  }

  const current = companies.find((company) => company.id === currentId);
  const section = (name: string) => (currentId ? adminPath(currentId, name) : '/admin');

  const navItems: NavItem[] = [
    { name: 'Overview', href: section('overview'), icon: IconAdminNavLayoutDashboard },
    { name: 'Members', href: section('members'), icon: IconAdminNavUsersRound },
    {
      name: 'Approvals',
      href: section('approvals'),
      icon: IconAdminNavUserCheck,
      highlight: Boolean(current?.pending_approvals),
      badge: current?.pending_approvals ? String(current.pending_approvals) : undefined,
    },
    { name: 'Invitations', href: section('invitations'), icon: IconAdminNavMail },
    { name: 'Analytics', href: section('analytics'), icon: IconAdminNavBarChart3 },
    { name: 'Activity', href: section('activity'), icon: IconAdminNavActivity },
    { name: 'Ownership', href: section('ownership'), icon: IconAdminNavKeyRound },
    { name: 'Settings', href: section('settings'), icon: IconAdminNavSettings },
  ];

  const switchCompany = (nextId: number) => {
    const rest = location.pathname.replace(/^\/admin\/\d+\/?/, '') || 'overview';
    navigate(adminPath(nextId, rest));
  };

  const companyPicker = (
    <div className="flex min-w-0 items-center gap-2.5 rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-3 py-1.5 text-sm">
      <IconAdminNavBuilding2 className="h-4 w-4 shrink-0 text-[var(--ui-accent)]" strokeWidth={1.75} />
      <span className="min-w-0 text-left">
        <span className="hidden text-[11px] text-[var(--ui-subtle)] sm:inline sm:mr-1.5">
          Company:
        </span>
        {companies.length > 1 && currentId ? (
          <select
            aria-label="Switch company"
            value={currentId}
            onChange={(event) => switchCompany(Number(event.target.value))}
            className="max-w-[200px] rounded bg-transparent font-medium text-[var(--ui-text)] focus:outline-none"
          >
            {companies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.name}
              </option>
            ))}
          </select>
        ) : (
          <span className="max-w-[160px] truncate font-medium text-[var(--ui-text)] sm:max-w-[240px]">
            {current?.name ?? (loaded ? '—' : 'Loading...')}
          </span>
        )}
      </span>
    </div>
  );

  return (
    <DashboardLayout
      isAdminConsole
      navItems={navItems}
      workspaceLabel="Admin console"
      topbarLeading={companyPicker}
      outletContext={{ companies, refreshCompanies } satisfies AdminConsoleContext}
    />
  );
};

export default AdminLayout;
