import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from '../components/navigation/Sidebar.jsx';
import TopNavigation from '../components/navigation/TopNavigation.jsx';

/**
 * Enterprise Main Shell
 * Integrates role-filtered collapsible sidebar, TopNavigation with quick switcher,
 * and high-aesthetics content viewport.
 */
function MainLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="h-screen w-screen overflow-hidden bg-slate-50 flex antialiased">
      {/* Mobile Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar Navigation */}
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <TopNavigation onToggleSidebar={() => setSidebarOpen((prev) => !prev)} />
        <div className="flex-1 overflow-y-auto min-h-0">
          <main className="p-4 sm:p-5 lg:p-6 max-w-[1600px] w-full mx-auto">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}

export default MainLayout;
