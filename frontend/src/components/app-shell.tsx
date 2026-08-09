import { DatabaseZap, FileClock, FileUp, LogOut, Moon, Search, Sun } from "lucide-react"
import { NavLink, Outlet } from "react-router-dom"

import { Button, buttonVariants } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useAuth } from "@/contexts/auth-context"
import { useTheme } from "@/contexts/theme-context"
import { cn } from "@/lib/utils"

const navItems = [
  { to: "/upload", label: "Nova importação", icon: FileUp, hint: "Validar e publicar um arquivo" },
  { to: "/history", label: "Histórico", icon: FileClock, hint: "Versões e diagnósticos" },
  { to: "/ledger", label: "Consultar Razão", icon: Search, hint: "Filtros, origem e exportação" },
]

export function AppShell() {
  const { session, signOut } = useAuth()
  const { theme, toggle } = useTheme()

  return (
    <div className="min-h-svh bg-background text-foreground">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r bg-sidebar md:flex">
        <div className="flex h-18 items-center gap-3 px-5">
          <div className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <DatabaseZap className="size-4.5" />
          </div>
          <div>
            <p className="text-sm font-semibold tracking-tight">Razão Cloud</p>
            <p className="text-[11px] text-muted-foreground">Data integrity workspace</p>
          </div>
        </div>
        <Separator />
        <nav className="flex-1 space-y-1.5 p-3" aria-label="Navegação principal">
          <p className="px-3 pt-2 pb-1 text-[10px] font-semibold tracking-[.16em] text-muted-foreground uppercase">
            Operação
          </p>
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  buttonVariants({ variant: "ghost" }),
                  "h-10 w-full justify-start gap-3 px-3 text-muted-foreground",
                  isActive && "bg-sidebar-accent text-sidebar-accent-foreground shadow-xs",
                )
              }
            >
              <item.icon className="size-4" />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="p-3">
          <div className="mb-3 rounded-xl border bg-background/65 p-3">
            <div className="flex items-center gap-2">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-50" />
                <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
              </span>
              <span className="text-xs font-medium">Backend local conectado</span>
            </div>
            <p className="mt-1.5 truncate text-[11px] text-muted-foreground">{session?.user.email}</p>
          </div>
          <div className="flex gap-2">
            <Tooltip>
              <TooltipTrigger
                render={<Button variant="outline" size="icon" onClick={toggle} aria-label="Alternar tema" />}
              >
                {theme === "light" ? <Moon /> : <Sun />}
              </TooltipTrigger>
              <TooltipContent>Usar tema {theme === "light" ? "escuro" : "claro"}</TooltipContent>
            </Tooltip>
            <Button variant="outline" className="flex-1 justify-start" onClick={() => void signOut()}>
              <LogOut /> Sair
            </Button>
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b bg-background/90 px-4 backdrop-blur-xl md:hidden">
        <div className="flex items-center gap-2.5">
          <div className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
            <DatabaseZap className="size-4" />
          </div>
          <span className="font-semibold">Razão Cloud</span>
        </div>
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" onClick={toggle} aria-label="Alternar tema">
            {theme === "light" ? <Moon /> : <Sun />}
          </Button>
          <Button variant="ghost" size="icon" onClick={() => void signOut()} aria-label="Sair">
            <LogOut />
          </Button>
        </div>
      </header>

      <nav className="fixed inset-x-3 bottom-3 z-30 grid grid-cols-3 rounded-2xl border bg-background/95 p-1.5 shadow-2xl backdrop-blur-xl md:hidden">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              cn(
                "flex min-h-13 flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-medium text-muted-foreground transition-colors",
                isActive && "bg-primary text-primary-foreground",
              )
            }
          >
            <item.icon className="size-4" />
            {item.label.replace("Nova ", "")}
          </NavLink>
        ))}
      </nav>

      <main className="min-h-svh pb-24 md:ml-64 md:pb-0">
        <Outlet />
      </main>
    </div>
  )
}
