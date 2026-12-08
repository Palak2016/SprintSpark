import React from 'react';
import { Outlet } from 'react-router-dom';
import { NavItem, Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { AssistantWidget } from './AssistantWidget';

/**
 * Shell shared by every workspace (Manager, Employee and the Admin console),
 * so they look and theme the same. The Admin console passes its own
 * navigation, workspace label and header content.
 */
export interface DashboardLayoutProps {
  navItems?: NavItem[];
  workspaceLabel?: string;
  /** Replaces the project picker in the top bar. */
  topbarLeading?: React.ReactNode;
  outletContext?: unknown;
  isAdminConsole?: boolean;
}

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  navItems,
  workspaceLabel,
  topbarLeading,
  outletContext,
  isAdminConsole = false,
}) => {
  const sidebarProps = { navItems, workspaceLabel, isAdminConsole };

  return (
    <div className="dashboard-layout min-h-screen bg-[var(--ui-canvas)] text-[var(--ui-text)]">
      <Sidebar {...sidebarProps} />

      <div className="dashboard-main-shell min-w-0">
        <div className="dashboard-topbar-shell sticky top-0 z-30 border-b border-[var(--ui-border)] bg-[var(--ui-sidebar)]">
          <Topbar leading={topbarLeading} />
        </div>

        <main className="dashboard-content-area relative min-h-[calc(100vh-56px)] overflow-x-auto bg-[var(--ui-canvas)] p-4 text-[var(--ui-text)] sm:p-6 lg:p-8">
          <div className="relative z-10 mx-auto w-full max-w-[1480px] text-[var(--ui-text)]">
            <Outlet context={outletContext} />
          </div>
        </main>
      </div>
      <AssistantWidget />
    </div>
  );
};

export default DashboardLayout;
