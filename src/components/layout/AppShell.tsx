import { NavLink, Outlet, Link } from "react-router-dom";
import {
  LayoutDashboard, Table2, Tag, Bookmark, Store, Boxes, LogOut, Upload,
} from "lucide-react";
import { Logo } from "@/components/layout/Logo";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/app",             label: "Dashboard",   icon: LayoutDashboard, end: true },
  { to: "/app/truth-table", label: "Truth Table", icon: Table2 },
  { to: "/app/deals",       label: "Live Deals",  icon: Tag },
  { to: "/app/candidates",  label: "Candidates",  icon: Bookmark },
  { to: "/app/items",       label: "Items",       icon: Boxes },
  { to: "/app/srp",         label: "SRP Manager", icon: Store },
  { to: "/app/import",      label: "Import",      icon: Upload },
];

export function AppShell() {
  const { profile, signOut } = useAuth();

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-white/5 p-5 lg:flex">
        <Link to="/" className="mb-9 block px-2">
          <Logo />
        </Link>

        <nav className="flex flex-1 flex-col gap-1">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors",
                  isActive
                    ? "bg-lime/10 font-medium text-lime"
                    : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                )
              }
            >
              <n.icon className="h-4 w-4" />
              {n.label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-white/5 pt-4">
          <p className="truncate px-3 text-sm font-medium">{profile?.display_name ?? "Signed in"}</p>
          <p className="truncate px-3 text-xs text-muted-foreground">{profile?.email}</p>
          <Button variant="ghost" size="sm" className="mt-3 w-full justify-start gap-2 rounded-xl" onClick={() => void signOut()}>
            <LogOut className="h-4 w-4" /> Sign out
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex items-center gap-3 overflow-x-auto border-b border-white/5 bg-background/90 px-4 py-3 backdrop-blur-xl lg:hidden">
          <Link to="/" className="shrink-0"><Logo /></Link>
          <nav className="flex gap-1">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) =>
                  cn(
                    "whitespace-nowrap rounded-full px-3 py-1.5 text-xs",
                    isActive ? "bg-lime text-zinc-950" : "text-muted-foreground",
                  )
                }
              >
                {n.label}
              </NavLink>
            ))}
          </nav>
        </header>

        <main className="min-w-0 flex-1 px-5 py-8 lg:px-10">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
