import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  IconFocusGuardian,
  IconSidebarActivityHistory,
  IconSidebarAdminTransfer,
  IconSidebarArrowLeftRight,
  IconSidebarArrowUpRight,
  IconSidebarBuilding2,
  IconSidebarCheck,
  IconSidebarChevronRight,
  IconSidebarCircleHelp,
  IconSidebarCompass,
  IconSidebarEmployeeAgenda,
  IconSidebarEmployeeLeave,
  IconSidebarEmployeeTasks,
  IconSidebarEmployeeUpdates,
  IconSidebarEmployeeWorkLogs,
  IconSidebarLogOut,
  IconSidebarManagerAgenda,
  IconSidebarManagerLeave,
  IconSidebarManagerTasks,
  IconSidebarManagerUpdates,
  IconSidebarManagerWorkLogs,
  IconSidebarMoon,
  IconSidebarMyOverview,
  IconSidebarOverview,
  IconSidebarProjects,
  IconSidebarRecoveryPlans,
  IconSidebarSettings,
  IconSidebarSun,
  IconSidebarTaskBoard,
  IconSidebarTeamCapacity,
  IconSidebarUserRound,
  IconSidebarUsersRound,
  IconSidebarX,
} from '../../icons';
import { Logo } from '../common/Logo';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import { WORKSPACE_LABELS, Workspace, workspaceHome } from '../../utils/workspace';
import { profilePhotoStorageKey } from '../../utils/profilePhoto';

interface SidebarProps {
  /** Overrides the workspace navigation (used by the Admin console). */
  navItems?: NavItem[];
  workspaceLabel?: string;
  isAdminConsole?: boolean;
}

export interface NavItem {
  name: string;
  href: string;
  icon: React.ElementType;
  highlight?: boolean;
  badge?: string;
}

const AccountAvatar: React.FC<{
  email?: string;
  avatarUrl?: string;
  size: 'small' | 'large';
}> = ({ email, avatarUrl, size }) => {
  const [localAvatarUrl] = useState(() => {
    if (!email) return undefined;

    try {
      return window.localStorage.getItem(profilePhotoStorageKey(email)) ?? undefined;
    } catch (error) {
      console.error('Could not load the local profile photo:', error);
      return undefined;
    }
  });
  const photoUrl =
    localAvatarUrl ||
    (avatarUrl?.includes('api.dicebear.com/7.x/initials') ? undefined : avatarUrl);
  const dimensions = size === 'small' ? 'h-8 w-8' : 'h-10 w-10';
  const iconDimensions = size === 'small' ? 'h-4 w-4' : 'h-5 w-5';

  return (
    <span
      className={`relative flex ${dimensions} shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--ui-border-strong)] bg-[var(--ui-accent-strong)] text-white`}
    >
      <IconSidebarUserRound
        aria-hidden="true"
        className={`dashboard-account-avatar-icon ${iconDimensions} text-white/90`}
        strokeWidth={1.75}
      />
      {photoUrl && (
        <img
          src={photoUrl}
          alt=""
          className="absolute inset-0 h-full w-full rounded-full object-cover"
          onError={(event) => {
            event.currentTarget.style.display = 'none';
          }}
        />
      )}
    </span>
  );
};

export const Sidebar: React.FC<SidebarProps> = ({
  navItems: customNavItems,
  workspaceLabel,
  isAdminConsole = false,
}) => {
  const { user, isManager, logout, canOpen, workspaces } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const navigationRef = useRef<HTMLDivElement>(null);

  const [incomingTransfers, setIncomingTransfers] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const loadIncomingTransfers = async () => {
      try {
        const transfers = await api.getIncomingCompanyTransfers();
        if (!cancelled) {
          setIncomingTransfers(transfers.filter((t) => t.status === 'PENDING').length);
        }
      } catch {
        // Not critical: the link just stays hidden.
      }
    };

    void loadIncomingTransfers();
    window.addEventListener('focus', loadIncomingTransfers);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', loadIncomingTransfers);
    };
  }, [location.pathname]);

  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [quickstartOpen, setQuickstartOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const savedTheme = window.localStorage.getItem('workpilot_theme');

    if (savedTheme === 'light' || savedTheme === 'dark') {
      return savedTheme;
    }

    return 'light';
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem('workpilot_theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!accountMenuOpen && !quickstartOpen && !mobileNavOpen) return;

    const closeOnOutsideClick = (event: MouseEvent) => {
      if (event.target instanceof Node && !accountMenuRef.current?.contains(event.target)) {
        setAccountMenuOpen(false);
        setThemeMenuOpen(false);
      }

      if (event.target instanceof Node && !navigationRef.current?.contains(event.target)) {
        setMobileNavOpen(false);
      }
    };

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAccountMenuOpen(false);
        setThemeMenuOpen(false);
        setQuickstartOpen(false);
        setMobileNavOpen(false);
      }
    };

    document.addEventListener('mousedown', closeOnOutsideClick);
    window.addEventListener('keydown', closeOnEscape);

    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [accountMenuOpen, quickstartOpen, mobileNavOpen]);

  const managerNav: NavItem[] = [
    { name: 'Overview', href: '/manager', icon: IconSidebarOverview },
    { name: 'Projects', href: '/manager/projects', icon: IconSidebarProjects },
    { name: 'Tasks Board', href: '/manager/tasks', icon: IconSidebarTaskBoard },
    { name: 'My Tasks', href: '/manager/my-tasks', icon: IconSidebarManagerTasks },
    { name: 'Daily Updates', href: '/manager/daily-updates', icon: IconSidebarManagerUpdates },
    { name: 'Agenda Alignment', href: '/manager/agenda-drift', icon: IconSidebarManagerAgenda },
    { name: 'Work Logs', href: '/manager/work-logs', icon: IconSidebarManagerWorkLogs },
    { name: 'Team & Capacity', href: '/manager/team', icon: IconSidebarTeamCapacity },
    { name: 'Leave Requests', href: '/manager/leave', icon: IconSidebarManagerLeave },
    {
      name: 'Recovery Plans',
      href: '/manager/recovery',
      icon: IconSidebarRecoveryPlans,
      badge: 'AI',
    },
    { name: 'Activity History', href: '/manager/audit', icon: IconSidebarActivityHistory },
    { name: 'Settings', href: '/manager/settings', icon: IconSidebarSettings },
  ];

  const employeeNav: NavItem[] = [
    { name: 'My Overview', href: '/employee', icon: IconSidebarMyOverview },
    { name: 'My Tasks', href: '/employee/tasks', icon: IconSidebarEmployeeTasks },
    { name: 'Work Logs', href: '/employee/work-logs', icon: IconSidebarEmployeeWorkLogs },
    { name: 'Daily Updates', href: '/employee/daily-updates', icon: IconSidebarEmployeeUpdates },
    { name: 'Agenda Alignment', href: '/employee/agenda-drift', icon: IconSidebarEmployeeAgenda },
    { name: 'Leave Requests', href: '/employee/leave', icon: IconSidebarEmployeeLeave },
    { name: 'Focus Guardian', href: '/employee/focus', icon: IconFocusGuardian },
  ];

  const transferItem: NavItem = {
    name: 'Admin Transfer',
    href: '/company-transfer',
    icon: IconSidebarAdminTransfer,
    highlight: true,
    badge: String(incomingTransfers),
  };

  const workspaceNav =
    customNavItems ?? (canOpen('manager') ? managerNav : canOpen('employee') ? employeeNav : []);
  const navItems = [...(incomingTransfers > 0 ? [transferItem] : []), ...workspaceNav];

  const navGroupDefinitions = isAdminConsole
    ? [
        { label: 'Company', names: ['Admin Transfer', 'Overview', 'Members', 'Approvals', 'Invitations'] },
        { label: 'Insights & governance', names: ['Analytics', 'Activity', 'Ownership', 'Settings'] },
      ]
    : isManager
      ? [
          { label: 'Workspace', names: ['Admin Transfer', 'Overview'] },
          {
            label: 'Project delivery',
            names: ['Projects', 'Tasks Board', 'My Tasks', 'Daily Updates', 'Agenda Alignment', 'Work Logs'],
          },
          {
            label: 'Team operations',
            names: ['Team & Capacity', 'Leave Requests', 'Recovery Plans', 'Activity History', 'Settings'],
          },
        ]
      : [
          { label: 'My workspace', names: ['Admin Transfer', 'My Overview', 'My Tasks'] },
          { label: 'Collaboration', names: ['Work Logs', 'Daily Updates', 'Agenda Alignment'] },
          { label: 'Personal tools', names: ['Leave Requests', 'Focus Guardian'] },
        ];

  const navigationGroups: { label: string; items: NavItem[] }[] = navGroupDefinitions
    .map((group) => ({
      label: group.label,
      items: navItems.filter((item) => group.names.includes(item.name)),
    }))
    .filter((group) => group.items.length > 0);

  const groupedNames = new Set(navGroupDefinitions.flatMap((group) => group.names));
  const ungroupedItems = navItems.filter((item) => !groupedNames.has(item.name));
  if (ungroupedItems.length > 0) {
    navigationGroups.push({ label: 'More', items: ungroupedItems });
  }

  const currentWorkspace: Workspace = isAdminConsole ? 'admin' : isManager ? 'manager' : 'employee';
  const switchTargets = workspaces.filter((w) => w !== currentWorkspace);

  const accountSettingsPath = canOpen('manager')
    ? '/manager/settings'
    : canOpen('employee')
      ? '/employee/settings'
      : '/profile';

  const quickstartLinks = isAdminConsole
    ? workspaceNav.slice(0, 3).map((item) => ({ label: `Open ${item.name}`, path: item.href }))
    : isManager
      ? [
          { label: 'Review your overview', path: '/manager' },
          { label: 'Manage projects', path: '/manager/projects' },
          { label: 'Open the tasks board', path: '/manager/tasks' },
        ]
      : [
          { label: 'Review your overview', path: '/employee' },
          { label: 'View your tasks', path: '/employee/tasks' },
          { label: 'Log your work', path: '/employee/work-logs' },
        ];

  const navigateFromMenu = (path: string) => {
    setAccountMenuOpen(false);
    setThemeMenuOpen(false);
    setQuickstartOpen(false);
    setMobileNavOpen(false);
    navigate(path);
  };

  const switchAccount = async () => {
    setAccountMenuOpen(false);
    setThemeMenuOpen(false);
    setMobileNavOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  const handleLogout = async () => {
    setAccountMenuOpen(false);
    setThemeMenuOpen(false);
    setMobileNavOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  const menuItemClass =
    'dashboard-account-menu-item flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-[var(--ui-text)] transition-colors hover:bg-[var(--ui-surface-raised)] focus-visible:outline-2 focus-visible:outline-[var(--ui-accent)]';

  const renderNavItem = (item: NavItem) => (
    <NavLink
      key={item.name}
      to={item.href}
      end={item.href === '/manager' || item.href === '/employee'}
      onClick={() => {
        setMobileNavOpen(false);
      }}
      className={({ isActive }) =>
        `dashboard-nav-item flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ui-accent)] ${
          isActive
            ? 'bg-[var(--ui-accent-soft)] text-[var(--ui-text)] shadow-[inset_2px_0_0_var(--ui-accent)]'
            : 'text-[var(--ui-muted)] hover:bg-[var(--ui-surface-raised)] hover:text-[var(--ui-text)]'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={`flex h-5 w-5 shrink-0 items-center justify-center ${
              isActive ? 'text-[var(--ui-accent)]' : 'text-[var(--ui-subtle)]'
            }`}
          >
            <item.icon className="h-4 w-4" strokeWidth={1.75} />
          </span>
          <span className="min-w-0 flex-1 truncate">{item.name}</span>
          {item.badge && (
            <span className="font-mono text-[11px] tabular-nums text-[var(--ui-subtle)]">
              {item.badge}
            </span>
          )}
        </>
      )}
    </NavLink>
  );

  const renderWorkspaceItem = (target: Workspace) => {
    const Icon = target === 'admin' ? IconSidebarBuilding2 : IconSidebarArrowLeftRight;
    return (
      <NavLink
        key={target}
        to={workspaceHome(target)}
        onClick={() => setMobileNavOpen(false)}
        className="flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium text-[var(--ui-muted)] transition-colors hover:bg-[var(--ui-surface-raised)] hover:text-[var(--ui-text)]"
      >
        <span className="flex h-5 w-5 shrink-0 items-center justify-center text-[var(--ui-subtle)]">
          <Icon className="h-4 w-4" strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1 truncate">{WORKSPACE_LABELS[target]}</span>
        <IconSidebarArrowUpRight className="h-3.5 w-3.5 text-[var(--ui-subtle)]" strokeWidth={1.75} />
      </NavLink>
    );
  };

  return (
    <div
      ref={navigationRef}
      className="dashboard-app-navigation relative border-r border-[var(--ui-border)] bg-[var(--ui-sidebar)] text-[var(--ui-text)]"
    >
      <div className="dashboard-sidebar-content flex min-h-screen flex-col gap-4 px-3 py-4">
        <div className="dashboard-sidebar-brand flex min-w-0 items-center overflow-hidden px-2">
          <Logo size="sm" showText />
        </div>

        <div className="dashboard-sidebar-workspace hidden min-w-0 items-center gap-2.5 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-raised)] px-2.5 py-2 lg:flex">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-accent)]">
            {isAdminConsole ? (
              <IconSidebarBuilding2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            ) : (
              <IconSidebarCompass className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
          </span>
          <span className="min-w-0">
            <span className="block text-[11px] leading-none text-[var(--ui-subtle)]">
              Workspace
            </span>
            <span className="mt-1 block max-w-37.5 truncate text-xs font-medium text-[var(--ui-text)]">
              {workspaceLabel ?? (isManager ? 'Manager workspace' : 'My workspace')}
            </span>
          </span>
        </div>

        <nav
          className="dashboard-primary-navigation hidden min-w-0 flex-1 flex-col gap-5 lg:flex"
          aria-label="Workspace navigation"
        >
          {navigationGroups.map((group) => (
            <section key={group.label} className="space-y-0.5">
              <h2 className="px-2.5 pb-1.5 pt-1 text-xs font-medium text-[var(--ui-subtle)]">
                {group.label}
              </h2>
              {group.items.map(renderNavItem)}
            </section>
          ))}
          {switchTargets.length > 0 && (
            <section className="space-y-0.5 border-t border-[var(--ui-border)] pt-4">
              <h2 className="px-2.5 pb-1.5 text-xs font-medium text-[var(--ui-subtle)]">
                Switch workspace
              </h2>
              {switchTargets.map(renderWorkspaceItem)}
            </section>
          )}
        </nav>

        <button
          type="button"
          aria-label="Toggle workspace navigation"
          aria-expanded={mobileNavOpen}
          onClick={() => {
            setMobileNavOpen((open) => !open);
            setAccountMenuOpen(false);
            setThemeMenuOpen(false);
          }}
          className="dashboard-sidebar-toggle ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-3 text-xs font-medium text-[var(--ui-text)] transition-colors hover:bg-[var(--ui-surface-raised)] lg:hidden"
        >
          Menu
          <IconSidebarChevronRight
            className={`h-3.5 w-3.5 transition-transform ${mobileNavOpen ? '-rotate-90' : 'rotate-90'}`}
            strokeWidth={1.75}
          />
        </button>

        <div ref={accountMenuRef} className="dashboard-account-area relative shrink-0">
          <button
            type="button"
            aria-label="Open account menu"
            aria-haspopup="menu"
            aria-expanded={accountMenuOpen}
            onClick={() => {
              setAccountMenuOpen(!accountMenuOpen);
              setThemeMenuOpen(false);
              setMobileNavOpen(false);
            }}
            className="flex items-center gap-2.5 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] p-1.5 pr-2.5 text-left transition-colors hover:bg-[var(--ui-surface-raised)] focus-visible:outline-2 focus-visible:outline-[var(--ui-accent)]"
          >
            <AccountAvatar
              key={user?.email}
              email={user?.email}
              avatarUrl={user?.avatar_url}
              size="small"
            />
            <span className="hidden min-w-0 flex-1 text-left lg:block">
              <span className="dashboard-account-name block max-w-32.5 truncate text-xs font-medium text-[var(--ui-text)]">
                {user?.full_name || 'Your account'}
              </span>
              <span className="dashboard-account-label mt-0.5 block text-[11px] text-[var(--ui-subtle)]">
                Account
              </span>
            </span>
            <IconSidebarChevronRight
              className={`hidden h-3.5 w-3.5 text-[var(--ui-subtle)] transition-transform lg:block ${
                accountMenuOpen ? '-rotate-90' : 'rotate-90'
              }`}
              strokeWidth={1.75}
            />
          </button>

          {accountMenuOpen && (
            <div className="dashboard-account-menu absolute right-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] p-2 shadow-[var(--shadow-popover)]">
              <div className="dashboard-account-summary mb-2 flex items-center gap-3 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-raised)] p-3">
                <AccountAvatar
                  key={user?.email}
                  email={user?.email}
                  avatarUrl={user?.avatar_url}
                  size="large"
                />

                <div className="min-w-0 flex-1">
                  <p className="dashboard-account-menu-name dashboard-account-name truncate text-sm font-medium text-[var(--ui-text)]">
                    {user?.full_name || 'Your account'}
                  </p>
                  <p className="dashboard-account-menu-email truncate text-xs text-[var(--ui-muted)]">
                    {user?.email}
                  </p>
                  <p className="dashboard-account-menu-role mt-1 text-xs font-medium text-[var(--ui-accent)]">
                    {[
                      canOpen('admin') && 'Company Admin',
                      canOpen('manager') && 'Manager',
                      canOpen('employee') && 'Employee',
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'No workspace'}
                  </p>
                </div>
              </div>

              <div className="space-y-0.5 py-1" role="menu" aria-label="Account menu">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => navigateFromMenu('/profile')}
                  className={menuItemClass}
                >
                  <IconSidebarUserRound className="h-4 w-4 text-[var(--ui-accent)]" strokeWidth={1.75} />
                  <span>Profile</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => navigateFromMenu(accountSettingsPath)}
                  className={menuItemClass}
                >
                  <IconSidebarSettings className="h-4 w-4 text-[var(--ui-accent)]" strokeWidth={1.75} />
                  <span>Account settings</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  aria-expanded={themeMenuOpen}
                  onClick={() => setThemeMenuOpen(!themeMenuOpen)}
                  className={menuItemClass}
                >
                  {theme === 'dark' ? (
                    <IconSidebarMoon className="h-4 w-4 text-[var(--ui-accent)]" strokeWidth={1.75} />
                  ) : (
                    <IconSidebarSun className="h-4 w-4 text-[var(--ui-accent)]" strokeWidth={1.75} />
                  )}

                  <span className="flex-1">Theme</span>

                  <IconSidebarChevronRight
                    className={`h-4 w-4 text-[var(--ui-subtle)] transition-transform ${
                      themeMenuOpen ? 'rotate-90' : ''
                    }`}
                    strokeWidth={1.75}
                  />
                </button>

                {themeMenuOpen && (
                  <div
                    className="ml-4 space-y-0.5 border-l border-[var(--ui-border)] py-1 pl-3"
                    role="group"
                    aria-label="Choose theme"
                  >
                    {(['dark', 'light'] as const).map((option) => (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={theme === option}
                        onClick={() => setTheme(option)}
                        className={`flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-sm capitalize transition-colors ${
                          theme === option
                            ? 'bg-[var(--ui-accent-soft)] font-medium text-[var(--ui-accent)]'
                            : 'text-[var(--ui-muted)] hover:bg-[var(--ui-surface-raised)] hover:text-[var(--ui-text)]'
                        }`}
                      >
                        <span>{option}</span>
                        {theme === option && <IconSidebarCheck className="h-4 w-4" strokeWidth={1.75} />}
                      </button>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    setThemeMenuOpen(false);
                    setQuickstartOpen(true);
                  }}
                  className={menuItemClass}
                >
                  <IconSidebarCircleHelp className="h-4 w-4 text-[var(--ui-accent)]" strokeWidth={1.75} />
                  <span>Open Quickstart</span>
                </button>

                <div className="my-1.5 border-t border-[var(--ui-border)]" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={switchAccount}
                  className={menuItemClass}
                >
                  <IconSidebarUsersRound className="h-4 w-4 text-[var(--ui-accent)]" strokeWidth={1.75} />
                  <span>Switch account</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  className="dashboard-account-menu-item dashboard-account-logout flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-[var(--ui-danger)] transition-colors hover:bg-[var(--ui-danger-bg)] focus-visible:outline-2 focus-visible:outline-[var(--ui-danger)]"
                >
                  <IconSidebarLogOut className="h-4 w-4" strokeWidth={1.75} />
                  <span>Log out</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {mobileNavOpen && (
        <div className="dashboard-mobile-nav border-t border-[var(--ui-border)] bg-[var(--ui-surface)] px-4 py-4 shadow-[var(--shadow-popover)] lg:hidden sm:px-6">
          <div>
            {navigationGroups.map((group) => (
              <section key={group.label} className="mb-4 last:mb-0">
                <h2 className="mb-1.5 px-2 text-xs font-medium text-[var(--ui-subtle)]">
                  {group.label}
                </h2>
                <div className="grid gap-1 sm:grid-cols-2">{group.items.map(renderNavItem)}</div>
              </section>
            ))}
            {switchTargets.length > 0 && (
              <section className="mt-4 border-t border-[var(--ui-border)] pt-4">
                <h2 className="mb-1.5 px-2 text-xs font-medium text-[var(--ui-subtle)]">
                  Switch workspace
                </h2>
                <div className="grid gap-1 sm:grid-cols-2">
                  {switchTargets.map(renderWorkspaceItem)}
                </div>
              </section>
            )}
          </div>
        </div>
      )}

      {quickstartOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="quickstart-title"
            className="dashboard-quickstart w-full max-w-md rounded-2xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] p-6 text-[var(--ui-text)] shadow-[var(--shadow-popover)]"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-mono text-xs font-medium text-[var(--ui-accent)]">
                  WorkPilot AI Guide
                </p>

                <h2
                  id="quickstart-title"
                  className="mt-1.5 text-lg font-medium tracking-tight text-[var(--ui-text)]"
                >
                  Quickstart
                </h2>

                <p className="mt-1.5 text-sm leading-6 text-[var(--ui-muted)]">
                  Start with your overview, then jump straight to the work you need to manage.
                </p>
              </div>

              <button
                type="button"
                aria-label="Close Quickstart"
                onClick={() => setQuickstartOpen(false)}
                className="rounded-lg p-1.5 text-[var(--ui-subtle)] transition-colors hover:bg-[var(--ui-surface-raised)] hover:text-[var(--ui-text)]"
                title="Close Quickstart"
              >
                <IconSidebarX className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="mt-5 space-y-2">
              {quickstartLinks.map((link, index) => (
                <button
                  key={link.path}
                  type="button"
                  onClick={() => navigateFromMenu(link.path)}
                  className="group flex w-full items-center gap-3 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-raised)] px-3.5 py-2.5 text-left transition-colors hover:border-[var(--ui-border-strong)]"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] font-mono text-xs font-medium text-[var(--ui-accent)]">
                    {index + 1}
                  </span>

                  <span className="flex-1 text-sm font-medium text-[var(--ui-text)]">
                    {link.label}
                  </span>

                  <IconSidebarArrowUpRight
                    className="h-4 w-4 text-[var(--ui-subtle)] transition-colors group-hover:text-[var(--ui-accent)]"
                    strokeWidth={1.75}
                  />
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setQuickstartOpen(false)}
              className="ui-btn-primary mt-5 h-10 w-full px-4"
            >
              Done
            </button>
          </section>
        </div>
      )}
    </div>
  );
};

export default Sidebar;
