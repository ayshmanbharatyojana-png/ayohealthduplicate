import { Outlet } from "react-router-dom"

import { Sidebar } from "@/components/layout/Sidebar"
import { Topbar } from "@/components/layout/Topbar"

export function AppShell() {
  return (
    <div className="app-shell flex min-h-svh w-full">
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
