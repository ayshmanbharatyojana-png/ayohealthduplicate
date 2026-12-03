import { Outlet } from "react-router-dom"

import { Sidebar } from "@/components/layout/Sidebar"
import { Topbar } from "@/components/layout/Topbar"

export function AppShell() {
  return (
    <div className="app-shell flex min-h-svh w-full">
      <style>{`
        .app-shell { background: #f3f6fb; }
        .app-main { background:
          radial-gradient(ellipse at 90% 0%, rgba(59,130,246,.055), transparent 34%),
          #f3f6fb; }
        .app-content { position: relative; }
        .app-topbar {
          background: rgba(255,255,255,.88) !important;
          border-color: #e3eaf3 !important;
          backdrop-filter: blur(18px);
          box-shadow: 0 3px 18px rgba(16,36,59,.035);
        }
        .app-sidebar {
          background: linear-gradient(180deg,#ffffff 0%,#f8fbff 100%) !important;
          border-color: #e2eaf4 !important;
          box-shadow: 5px 0 24px rgba(16,36,59,.035);
        }
        .dark .app-shell, .dark .app-main { background: #0b1422; }
        .dark .app-topbar { background: rgba(15,27,44,.88) !important; border-color: #22344b !important; }
        .dark .app-sidebar { background: linear-gradient(180deg,#101f33,#0d1929) !important; border-color:#24364d !important; }
      `}</style>
      <Sidebar />
      <div className="app-main flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main className="app-content min-w-0 flex-1 p-4 sm:p-6 lg:p-7">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
