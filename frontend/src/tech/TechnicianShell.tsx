import {
  Activity,
  Bell,
  Bot,
  ClipboardList,
  FileText,
  Flame,
  Heart,
  Home,
  LifeBuoy,
  LogOut,
  Menu,
  Moon,
  PlusCircle,
  Search,
  Sun,
  User,
  X,
} from "lucide-react";
import { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";

import { useTheme } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { cn, initials } from "@/lib/utils";
import { useUnreadCount } from "@/tech/shared";

// The mobile app's tabs first (Home, Diagnose, Add Issue, Documents, Profile),
// then what its Home screen links to.
const NAV = [
  { to: "/", label: "Home", icon: Home, end: true },
  { to: "/assistant", label: "AI Assistant", icon: Bot, end: false },
  { to: "/diagnose", label: "Diagnose", icon: Activity, end: false },
  { to: "/issues", label: "My Issues", icon: ClipboardList, end: false },
  { to: "/documents", label: "Documents", icon: FileText, end: false },
  { to: "/models", label: "Boiler Models", icon: Flame, end: false },
  { to: "/favorites", label: "Favorites", icon: Heart, end: false },
  { to: "/search", label: "Quick Search", icon: Search, end: false },
  { to: "/notifications", label: "Notifications", icon: Bell, end: false, badge: true },
  { to: "/profile", label: "Profile", icon: User, end: false },
  { to: "/support", label: "Help & Support", icon: LifeBuoy, end: false },
];

/** Layout of the technicians' web panel: the mobile app's sections, no admin tools. */
export function TechnicianShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { dark, toggle } = useTheme();
  const unread = useUnreadCount();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="flex h-full">
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-border bg-card transition-transform lg:static lg:translate-x-0",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-14 items-center gap-2.5 border-b border-border px-4">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Flame className="size-4.5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight">HERZ Energia</p>
            <p className="truncate text-xs text-muted-foreground">Technician panel</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="ml-auto lg:hidden"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          >
            <X />
          </Button>
        </div>

        <div className="p-3 pb-0">
          <Button
            className="w-full"
            onClick={() => {
              setMobileOpen(false);
              navigate("/issues/new");
            }}
          >
            <PlusCircle />
            Add Issue
          </Button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {NAV.map(({ to, label, icon: Icon, end, badge }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-primary/12 text-primary"
                    : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                )
              }
            >
              <Icon className="size-4 shrink-0" />
              <span className="flex-1">{label}</span>
              {badge && unread > 0 && (
                <span className="rounded-full bg-destructive px-1.5 text-xs font-semibold text-white">
                  {unread > 9 ? "9+" : unread}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-border p-3">
          <Link
            to="/profile"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-3 rounded-md px-2 py-2 hover:bg-accent"
          >
            <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/12 text-xs font-semibold text-primary">
              {user ? initials(user.full_name) : "?"}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{user?.full_name}</p>
              <p className="truncate text-xs text-muted-foreground">Technician</p>
            </div>
          </Link>
          <div className="mt-1 flex gap-1">
            <Button variant="ghost" size="sm" className="flex-1 justify-start" onClick={toggle}>
              {dark ? <Sun /> : <Moon />}
              {dark ? "Light" : "Dark"}
            </Button>
            <Button variant="ghost" size="sm" className="flex-1 justify-start" onClick={handleLogout}>
              <LogOut />
              Sign out
            </Button>
          </div>
        </div>
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden
        />
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center gap-3 border-b border-border bg-card px-4 lg:hidden">
          <Button variant="ghost" size="icon" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
            <Menu />
          </Button>
          <span className="flex-1 text-sm font-semibold">HERZ Energia</span>
          <Link to="/notifications" className="relative rounded-md p-2 hover:bg-accent" aria-label="Notifications">
            <Bell className="size-5" />
            {unread > 0 && (
              <span className="absolute top-0.5 right-0.5 rounded-full bg-destructive px-1 text-[10px] font-semibold text-white">
                {unread > 9 ? "9+" : unread}
              </span>
            )}
          </Link>
        </header>

        <main className="scrollbar-thin flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
