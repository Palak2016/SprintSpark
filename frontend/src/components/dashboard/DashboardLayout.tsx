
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
    <div className="dashboard-layout min-h-screen bg-[#100B1D] text-[#FAF8FF]">
      <Sidebar {...sidebarProps} />

      <div className="dashboard-main-shell min-w-0">
        <div className="dashboard-topbar-shell sticky top-0 z-30">
          <Topbar leading={topbarLeading} />
        </div>

        <main className="dashboard-content-area relative min-h-[calc(100vh-56px)] overflow-x-auto bg-[#100B1D] p-4 text-[#FAF8FF] sm:p-6 lg:p-8">
          <div className="relative z-10 mx-auto w-full max-w-400 text-[#FAF8FF]">
            <div className="[&_h1]:text-[#FAF8FF] [&_h2]:text-[#FAF8FF] [&_h3]:text-[#FAF8FF] [&_p]:text-[#B7ADC9] [&_label]:text-[#B7ADC9]">
              <Outlet context={outletContext} />
            </div>
          </div>
        </main>
      </div>
      <AssistantWidget />
    </div>
  );
};

export default DashboardLayout;