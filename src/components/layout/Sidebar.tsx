import { useState } from "react"
import { NavLink, useLocation } from "react-router-dom"
import { LogIn, UserPlus, Menu, X } from "lucide-react"
import { navItems, type NavChild } from "@/lib/nav"
import { cn } from "@/lib/utils"

function Logo() {
  return (
    <div className="sidebar-brand mx-3 mb-4 mt-4 flex items-center gap-3 rounded-2xl px-3 py-3">
      <img
        src={`${import.meta.env.BASE_URL}ayodhya-logo.svg`}
        alt="Ayodhya Logo"
        className="h-10 w-10 shrink-0 rounded-xl object-contain drop-shadow-sm"
      />

      <span className="text-[17px] font-extrabold tracking-tight text-foreground">
        Ayodhya Health
      </span>
    </div>
  )
}

// Exact route matching.
function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/"
  return pathname === href
}

// Check whether a route belongs to a menu or its descendants.
function subtreeActive(
  pathname: string,
  node: { href: string; children?: NavChild[] }
): boolean {
  if (isActive(pathname, node.href)) return true

  return (
    node.children?.some((child) =>
      subtreeActive(pathname, child)
    ) ?? false
  )
}

// Render nested submenu items.
function NavChildItem({
  child,
  pathname,
  onNavigate,
  depth,
}: {
  child: NavChild
  pathname: string
  onNavigate?: () => void
  depth: number
}) {
  const hasChildren = !!child.children?.length

  const active = hasChildren
    ? subtreeActive(pathname, child)
    : isActive(pathname, child.href)

  return (
    <li>
      <NavLink
        to={child.href}
        onClick={onNavigate}
        className={cn(
          "block truncate rounded-md px-2 py-1.5 text-[13px] font-medium transition-colors",
          active
            ? "text-primary"
            : "text-muted-foreground hover:text-foreground"
        )}
      >
        {child.label}
      </NavLink>

      {hasChildren && active && (
        <ul
          className={cn(
            "border-sidebar-border mt-0.5 flex flex-col gap-0.5 border-l pl-4",
            depth === 0 && "ml-1.5"
          )}
        >
          {child.children!.map((grandchild) => (
            <NavChildItem
              key={grandchild.href}
              child={grandchild}
              pathname={pathname}
              onNavigate={onNavigate}
              depth={depth + 1}
            />
          ))}
        </ul>
      )}
    </li>
  )
}

// Main sidebar content.
function NavContent({
  onNavigate,
}: {
  onNavigate?: () => void
}) {
  const { pathname } = useLocation()

  // Find the most specific matching top-level menu.
  const activeItem = navItems
    .filter((item) => subtreeActive(pathname, item))
    .sort((a, b) => b.href.length - a.href.length)[0]

  return (
    <div className="flex h-full flex-col">
      <Logo />

      <style>{`
        .sidebar-brand {
          background: linear-gradient(115deg,rgba(37,99,235,.09),rgba(13,148,136,.07));
          border: 1px solid rgba(37,99,235,.12);
          box-shadow: 0 8px 22px rgba(16,36,59,.055);
        }
        .sidebar-navitem { min-height: 42px; }
        .sidebar-navitem > span:first-of-type {
          width: 29px; height: 29px; flex: 0 0 29px;
          display:flex; align-items:center; justify-content:center;
          border-radius: 10px;
          background: linear-gradient(145deg,rgba(37,99,235,.11),rgba(13,148,136,.08));
          color: #3975d7;
          box-shadow: inset 0 1px 0 rgba(255,255,255,.85), 0 2px 7px rgba(16,36,59,.05);
          transition: transform .2s ease, box-shadow .2s ease;
        }
        .sidebar-navitem:hover > span:first-of-type { transform: translateY(-1px) scale(1.04); box-shadow:0 5px 12px rgba(37,99,235,.13); }
        .sidebar-navitem-active {
          background: linear-gradient(100deg,rgba(37,99,235,.13),rgba(13,148,136,.07)) !important;
          color: #1d5fc5 !important;
          border: 1px solid rgba(37,99,235,.14);
          box-shadow: 0 5px 16px rgba(37,99,235,.09);
          position: relative;
        }
        .sidebar-navitem-active:before {
          content:""; position:absolute; left:-1px; top:8px; bottom:8px; width:3px;
          border-radius:0 5px 5px 0; background:linear-gradient(#3984f5,#0d9488);
        }
        .sidebar-navitem-active > span:first-of-type {
          color:#fff; background:linear-gradient(140deg,#3984f5,#5268d8);
          box-shadow:0 4px 12px rgba(57,120,237,.28);
        }
        .sidebar-subitem { border-radius:9px; }
        .sidebar-subitem:hover { background:rgba(37,99,235,.055); }
        .sidebar-subitem.text-primary { background:rgba(37,99,235,.075); font-weight:700; }
        .dark .sidebar-brand { background:linear-gradient(115deg,rgba(59,130,246,.17),rgba(13,148,136,.12)); border-color:#29415d; }
        .dark .sidebar-navitem-active { color:#9fc5ff !important; background:linear-gradient(100deg,rgba(37,99,235,.25),rgba(13,148,136,.13)) !important; border-color:#31537c; }
        .dark .sidebar-navitem > span:first-of-type { background:linear-gradient(145deg,rgba(59,130,246,.2),rgba(13,148,136,.14)); color:#8bb9ff; }
        .dark .sidebar-navitem-active > span:first-of-type { color:white; background:linear-gradient(140deg,#3978ed,#625bd5); }
      `}</style>
      <nav className="flex-1 overflow-y-auto px-3 pb-2">
        {/* Main health portal navigation */}
        <ul className="flex flex-col gap-1">
          {navItems.map((item) => {
            const active = activeItem?.href === item.href

            const showChildren =
              active && !!item.children?.length

            return (
              <li key={item.href}>
                <NavLink
                  to={item.href}
                  onClick={onNavigate}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                    active
                      ? "bg-sidebar-active-bg text-sidebar-active-foreground"
                      : "text-sidebar-foreground hover:bg-muted"
                  )}
                >
                  <item.icon
                    className="size-4 shrink-0"
                    strokeWidth={2}
                  />

                  <span className="truncate">
                    {item.label}
                  </span>
                </NavLink>

                {showChildren && (
                  <ul className="mt-0.5 ml-[1.15rem] flex flex-col gap-0.5 border-l border-sidebar-border pl-4">
                    {item.children!.map((child) => (
                      <NavChildItem
                        key={child.href}
                        child={child}
                        pathname={pathname}
                        onNavigate={onNavigate}
                        depth={0}
                      />
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>

        {/* Authentication navigation */}
        <div className="my-3 h-px bg-sidebar-border" />

        <p className="text-muted-foreground px-3 pb-1 text-[11px] font-semibold tracking-wide uppercase">
          Authentication
        </p>

        <ul className="flex flex-col gap-1">
          <li>
            <NavLink
              to="/signin"
              onClick={onNavigate}
              className="text-sidebar-foreground hover:bg-muted flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors"
            >
              <LogIn className="size-4 shrink-0" strokeWidth={2} />
              <span className="truncate">Sign In</span>
            </NavLink>
          </li>

          <li>
            <NavLink
              to="/signup"
              onClick={onNavigate}
              className="text-sidebar-foreground hover:bg-muted flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors"
            >
              <UserPlus className="size-4 shrink-0" strokeWidth={2} />
              <span className="truncate">Sign Up</span>
            </NavLink>
          </li>
        </ul>
      </nav>
    </div>
  )
}

// Desktop sidebar.
export function Sidebar() {
  return (
    <aside className="app-sidebar bg-sidebar border-sidebar-border sticky top-0 hidden h-svh w-64 shrink-0 border-r lg:block">
      <NavContent />
    </aside>
  )
}


// Mobile sidebar drawer.
export function MobileSidebar() {
  const [open, setOpen] = useState(false)

  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center justify-center rounded-xl border border-border/70 bg-background/80 p-2 shadow-sm"
        aria-label="Open navigation menu"
        aria-expanded={open}
      >
        <Menu className="size-5" />
      </button>

      {open && (
        <div className="fixed inset-0 z-[100] isolate"
             onClick={() => setOpen(false)}
        >

          {/* Background overlay */}
          <button
            type="button"
            className="fixed inset-0 z-0 bg-black/50"
            onClick={() => setOpen(false)}
            aria-label="Close navigation menu"
          />

          {/* Navigation drawer */}
          <aside
            onClick={(event) => event.stopPropagation()}
            className="app-sidebar fixed inset-y-0 left-0 z-10 flex h-dvh w-[min(18rem,85vw)] flex-col overflow-hidden border-r bg-sidebar shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation"
          >
            {/* Close button */}
            <div className="flex shrink-0 justify-end border-b border-sidebar-border p-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md p-2 hover:bg-muted"
                aria-label="Close navigation menu"
              >
                <X className="size-5" />
              </button>
            </div>

            {/* Navigation content */}
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <NavContent onNavigate={() => setOpen(false)} />
            </div>
          </aside>
        </div>
      )}
    </div>
  )
}


// Mobile sidebar.
export function SidebarMobileContent({
  onNavigate,
}: {
  onNavigate?: () => void
}) {
  return <NavContent onNavigate={onNavigate} />
}
