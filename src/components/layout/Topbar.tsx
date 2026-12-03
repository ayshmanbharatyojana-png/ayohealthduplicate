import { useTheme } from "@/components/layout/ThemeProvider"
import { Button } from "@/components/ui/button"
import { MobileSidebar } from "@/components/layout/Sidebar"
import { Moon, Sun } from "lucide-react"

export function Topbar() {
  const { theme, toggleTheme } = useTheme()

  return (
    <header className="app-topbar sticky top-0 z-30 flex h-[68px] shrink-0 items-center justify-between border-b px-4 sm:px-6">

      {/* Mobile navigation */}
      <div className="lg:hidden">
        <MobileSidebar />
      </div>

      {/* Theme button */}
      <div className="ml-auto">
        <Button
          variant="ghost"
          size="icon"
          className="theme-toggle rounded-xl border border-border/70 bg-background/70 text-muted-foreground shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:bg-primary/5 hover:text-primary hover:shadow-md"
          onClick={toggleTheme}
          aria-label="Toggle theme"
        >
          {theme === "dark" ? (
            <Sun className="size-5" />
          ) : (
            <Moon className="size-5" />
          )}
        </Button>
      </div>

    </header>
  )
}
