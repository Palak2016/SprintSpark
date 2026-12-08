import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  IconDashboardArrowUpRight,
  IconDashboardBell,
  IconDashboardCheck,
  IconDashboardCheckCheck,
  IconDashboardChevronDown,
  IconDashboardFolderKanban,
  IconDashboardLayers3,
  IconDashboardLogOut,
} from '../../icons';
import { useAuth } from '../../context/AuthContext';
import { useProject } from '../../context/ProjectContext';
import { api } from '../../services/api';
import { Notification } from '../../types';
import { formatIndianDateTime } from '../../utils/date';

interface TopbarProps {
  /** Shown instead of the project picker (the Admin console's company picker). */
  leading?: React.ReactNode;
}

export const Topbar: React.FC<TopbarProps> = ({ leading }) => {
  const { logout } = useAuth();
  const { projects, activeProject, setActiveProject } = useProject();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProjectMenu, setShowProjectMenu] = useState(false);
  const [markingRead, setMarkingRead] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const projectMenuRef = useRef<HTMLDivElement>(null);
  const notificationsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;

    const loadNotifications = async () => {
      try {
        const data = await api.getNotifications();

        if (!cancelled) {
          setNotifications(data);
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to load notifications:', err);
        }
      }
    };

    void loadNotifications();

    const intervalId = window.setInterval(() => void loadNotifications(), 30_000);
    window.addEventListener('focus', loadNotifications);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', loadNotifications);
    };
  }, []);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target;

      if (!(target instanceof Node)) return;

      if (!projectMenuRef.current?.contains(target)) {
        setShowProjectMenu(false);
      }

      if (!notificationsRef.current?.contains(target)) {
        setShowNotifications(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowProjectMenu(false);
        setShowNotifications(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const handleMarkAllRead = async () => {
    if (markingRead || unreadCount === 0) return;

    setMarkingRead(true);

    try {
      await api.markAllNotificationsRead();

      setNotifications((previous) =>
        previous.map((notification) => ({
          ...notification,
          is_read: true,
        })),
      );
    } catch (err) {
      console.error('Failed to mark notifications read:', err);
    } finally {
      setMarkingRead(false);
    }
  };

  const notificationTarget = (notification: Notification) => {
    const link = notification.link;
    if (!link || !link.startsWith('/') || link.startsWith('//')) return null;
    if (link === '/login') return null;
    return link;
  };

  const openNotification = (notification: Notification) => {
    const target = notificationTarget(notification);
    if (!target) return;

    setShowNotifications(false);

    if (!notification.is_read) {
      setNotifications((previous) =>
        previous.map((n) => (n.id === notification.id ? { ...n, is_read: true } : n)),
      );
      api.markNotificationRead(notification.id).catch((err) => {
        console.error('Failed to mark notification read:', err);
      });
    }

    navigate(target);
  };

  const unreadCount = notifications.filter((notification) => !notification.is_read).length;

  const handleLogout = async () => {
    if (loggingOut) return;

    setLoggingOut(true);

    try {
      await logout();
      navigate('/login', { replace: true });
    } catch (err) {
      console.error('Failed to log out:', err);
      setLoggingOut(false);
    }
  };

  const controlClass =
    'rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-text)] transition-colors hover:bg-[var(--ui-surface-raised)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ui-accent)]';

  return (
    <header className="relative z-10 flex h-14 shrink-0 items-center justify-between gap-3 px-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        {leading ?? (
          <div ref={projectMenuRef} className="relative min-w-0">
            <button
              type="button"
              aria-expanded={showProjectMenu}
              aria-haspopup="menu"
              onClick={() => {
                setShowProjectMenu((previous) => !previous);
                setShowNotifications(false);
              }}
              className={`flex max-w-full items-center gap-2.5 px-3 py-1.5 text-sm ${controlClass}`}
            >
              <IconDashboardFolderKanban
                className="h-4 w-4 shrink-0 text-[var(--ui-accent)]"
                strokeWidth={1.75}
              />

              <span className="min-w-0 text-left">
                <span className="hidden text-[11px] leading-none text-[var(--ui-subtle)] sm:inline sm:mr-1.5">
                  Project:
                </span>

                <span className="max-w-36 truncate font-medium text-[var(--ui-text)] sm:max-w-52">
                  {activeProject?.name || 'Select Project'}
                </span>
              </span>

              <IconDashboardChevronDown
                className={`h-4 w-4 shrink-0 text-[var(--ui-subtle)] transition-transform ${
                  showProjectMenu ? 'rotate-180' : ''
                }`}
                strokeWidth={1.75}
              />
            </button>

            {showProjectMenu && (
              <div
                role="menu"
                aria-label="Select active project"
                className="absolute left-0 top-full z-40 mt-2 w-[min(19rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] p-2 shadow-[var(--shadow-popover)]"
              >
                <div className="flex items-center gap-2.5 border-b border-[var(--ui-border)] px-3 py-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-raised)] text-[var(--ui-accent)]">
                    <IconDashboardLayers3 className="h-4 w-4" strokeWidth={1.75} />
                  </div>

                  <div>
                    <p className="text-sm font-medium text-[var(--ui-text)]">Your projects</p>
                    <p className="text-xs text-[var(--ui-subtle)]">Choose an active workspace</p>
                  </div>
                </div>

                <div className="max-h-64 overflow-y-auto py-1.5">
                  {projects.length === 0 ? (
                    <div className="px-4 py-6 text-center">
                      <IconDashboardFolderKanban
                        className="mx-auto mb-2 h-5 w-5 text-[var(--ui-subtle)]"
                        strokeWidth={1.75}
                      />
                      <p className="text-sm text-[var(--ui-text)]">No projects available</p>
                      <p className="mt-1 text-xs text-[var(--ui-muted)]">
                        Projects will appear here when available.
                      </p>
                    </div>
                  ) : (
                    projects.map((project) => {
                      const isActive = activeProject?.id === project.id;

                      return (
                        <button
                          key={project.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setActiveProject(project);
                            setShowProjectMenu(false);
                          }}
                          className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition-colors ${
                            isActive
                              ? 'bg-[var(--ui-accent-soft)] text-[var(--ui-text)]'
                              : 'text-[var(--ui-muted)] hover:bg-[var(--ui-surface-raised)] hover:text-[var(--ui-text)]'
                          }`}
                        >
                          <IconDashboardFolderKanban
                            className={`h-4 w-4 shrink-0 ${
                              isActive ? 'text-[var(--ui-accent)]' : 'text-[var(--ui-subtle)]'
                            }`}
                            strokeWidth={1.75}
                          />

                          <span className="min-w-0 flex-1 truncate text-sm font-medium">
                            {project.name}
                          </span>

                          {isActive && (
                            <IconDashboardCheck
                              className="h-4 w-4 shrink-0 text-[var(--ui-accent)]"
                              strokeWidth={1.75}
                            />
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
        <div ref={notificationsRef} className="relative">
          <button
            type="button"
            aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
            aria-expanded={showNotifications}
            aria-haspopup="dialog"
            onClick={() => {
              setShowNotifications((previous) => !previous);
              setShowProjectMenu(false);
            }}
            className={`relative flex h-9 w-9 items-center justify-center ${controlClass}`}
            title={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
          >
            <span key={unreadCount} className={unreadCount > 0 ? 'dashboard-notification-bell-ring inline-flex' : 'inline-flex'}>
              <IconDashboardBell
                className={`dashboard-notification-bell h-4 w-4 ${unreadCount > 0 ? 'is-unread' : ''}`}
                strokeWidth={1.9}
              />
            </span>

            {unreadCount > 0 && (
              <span
                key={`badge-${unreadCount}`}
                aria-hidden="true"
                className="dashboard-notification-badge absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold leading-none tabular-nums"
              >
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {showNotifications && (
            <div
              role="dialog"
              aria-label="Notifications"
              className="absolute right-0 top-full z-40 mt-2 w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] shadow-[var(--shadow-popover)]"
            >
              <div className="flex items-center justify-between gap-3 border-b border-[var(--ui-border)] px-4 py-3.5">
                <div>
                  <h2 className="text-sm font-medium text-[var(--ui-text)]">Notifications</h2>
                  <p className="mt-0.5 text-xs text-[var(--ui-subtle)]">
                    {unreadCount === 0
                      ? 'You are all caught up'
                      : `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}`}
                  </p>
                </div>

                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    disabled={markingRead}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-[var(--ui-accent)] transition-colors hover:bg-[var(--ui-accent-soft)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <IconDashboardCheckCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {markingRead ? 'Updating...' : 'Mark all read'}
                  </button>
                )}
              </div>

              <div className="max-h-[min(22rem,60vh)] divide-y divide-[var(--ui-border)] overflow-y-auto">
                {notifications.length === 0 ? (
                  <div className="px-5 py-8 text-center">
                    <IconDashboardBell
                      className="mx-auto mb-2 h-5 w-5 text-[var(--ui-subtle)]"
                      strokeWidth={1.75}
                    />
                    <p className="text-sm font-medium text-[var(--ui-text)]">All quiet here</p>
                    <p className="mt-1 text-xs text-[var(--ui-muted)]">
                      You don&apos;t have any notifications yet.
                    </p>
                  </div>
                ) : (
                  notifications.map((notification) => {
                    const clickable = notificationTarget(notification) !== null;

                    return (
                      <div
                        key={notification.id}
                        role={clickable ? 'button' : undefined}
                        tabIndex={clickable ? 0 : undefined}
                        onClick={clickable ? () => openNotification(notification) : undefined}
                        onKeyDown={
                          clickable
                            ? (event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                  event.preventDefault();
                                  openNotification(notification);
                                }
                              }
                            : undefined
                        }
                        className={`dashboard-notification-item relative px-4 py-3 transition-colors ${
                          notification.is_read ? 'is-read' : 'is-unread'
                        } ${
                          clickable
                            ? 'cursor-pointer hover:bg-[var(--ui-surface-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ui-accent)]'
                            : ''
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <span
                            aria-hidden="true"
                            className={`dashboard-notification-dot mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                              notification.is_read ? 'is-read' : 'is-unread'
                            }`}
                          />

                          <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-2 text-sm text-[var(--ui-text)]">
                              <span className={`min-w-0 ${notification.is_read ? 'font-normal' : 'font-semibold'}`}>
                                {notification.title}
                              </span>
                              {!notification.is_read && (
                                <span className="dashboard-notification-new shrink-0 rounded-full px-1.5 py-px text-[10px] font-semibold uppercase tracking-[0.04em]">
                                  New
                                </span>
                              )}
                              <span className="sr-only">{notification.is_read ? '(read)' : '(unread)'}</span>
                            </p>

                            <p className="mt-0.5 text-xs leading-5 text-[var(--ui-muted)]">
                              {notification.message}
                            </p>

                            <span className="mt-1.5 block font-mono text-[11px] text-[var(--ui-subtle)]">
                              {formatIndianDateTime(notification.created_at)}
                            </span>
                          </div>

                          {clickable && (
                            <IconDashboardArrowUpRight
                              className="mt-1 h-4 w-4 shrink-0 text-[var(--ui-subtle)]"
                              strokeWidth={1.75}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="border-t border-[var(--ui-border)] bg-[var(--ui-surface-raised)] px-4 py-2">
                <p className="text-center text-xs text-[var(--ui-subtle)]">
                  WorkPilot AI · Workspace updates
                </p>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          title="Sign out of your account"
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-3 text-xs font-medium text-[var(--ui-muted)] transition-colors hover:border-[var(--ui-danger-border)] hover:bg-[var(--ui-danger-bg)] hover:text-[var(--ui-danger)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <IconDashboardLogOut className="h-4 w-4" strokeWidth={1.75} />
          <span className="hidden sm:inline">{loggingOut ? 'Signing out...' : 'Logout'}</span>
        </button>
      </div>
    </header>
  );
};

export default Topbar;
