import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowUpLeft,
  BarChart3,
  Bell,
  ChevronLeft,
  ChevronRight,
  FileText,
  LogOut,
  Map,
  MessageCircle,
  Moon,
  Search,
  Shield,
  Sun,
} from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import LocationSearch from "@/components/LocationSearch";
import { cn } from "@/lib/utils";
import AIAssistant from "@/components/AIAssistant";
import DemoRecorder from "@/components/DemoRecorder";

const sidebarStorageKey = "dagawie-sidebar-collapsed";
const themeStorageKey = "dagawie-theme";

const NAV_ITEMS = [
  { label: "DagaWitness", hint: "Satellite change", icon: Map, path: "/dagawitness" },
  { label: "DagaSearch", hint: "AI assistant", icon: Search, path: "/dagasearch" },
  { label: "Early Warning", hint: "Thresholds & alerts", icon: Shield, path: "/early-warning" },
  { label: "Reports", hint: "Saved analyses", icon: FileText, path: "/dashboard" },
  { label: "Analytics", hint: "Usage & trends", icon: BarChart3, path: "/analytics" },
];

function Wordmark({ compact }: { compact?: boolean }) {
  return (
    <Link to="/home" className="flex min-w-0 items-center gap-2.5" title="Dagawie Intelligence">
      <img src="/dagawie-logo.jpg" alt="Dagawie Intelligence" className="h-7 w-7 flex-shrink-0 rounded-full" />
      {!compact && (
        <span className="truncate text-[12px] font-semibold uppercase tracking-[0.02em] text-foreground">
          Dagawie
          <span className="mx-[3px] inline-block h-[5px] w-[5px] -translate-y-[2px] rounded-full bg-primary" />
          Intelligence
        </span>
      )}
    </Link>
  );
}

function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <aside
      className={cn(
        "relative flex h-full flex-shrink-0 flex-col overflow-hidden border-r border-border bg-card transition-[width] duration-300 ease-[cubic-bezier(.16,1,.3,1)]",
        collapsed ? "w-[64px]" : "w-[232px] max-md:w-[64px]",
      )}
    >
      <div className={cn("flex h-14 flex-shrink-0 items-center border-b border-border px-4", collapsed && "justify-center px-2", "max-md:justify-center max-md:px-2")}>
        <span className="max-md:hidden">
          <Wordmark compact={collapsed} />
        </span>
        <span className="md:hidden">
          <Wordmark compact />
        </span>
      </div>

      <nav className="flex-shrink-0 px-2.5 pt-5" aria-label="Workspace">
        <p className={cn("label-mono mb-3 px-2 text-muted-foreground/70", collapsed && "hidden", "max-md:hidden")}>Workspace</p>
        <ul className="space-y-0.5">
          {NAV_ITEMS.map(({ label, hint, icon: Icon, path }, i) => {
            const active = location.pathname === path;
            return (
              <li key={path}>
                <button
                  type="button"
                  title={label}
                  aria-current={active ? "page" : undefined}
                  onClick={() => navigate(path)}
                  className={cn(
                    "group relative flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left transition-colors max-md:justify-center max-md:px-0",
                    collapsed && "justify-center px-0",
                    active ? "bg-foreground/[0.06] text-foreground" : "text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "absolute left-0 top-1/2 h-5 w-[2px] -translate-y-1/2 rounded-full bg-primary transition-opacity",
                      active ? "opacity-100" : "opacity-0",
                    )}
                    aria-hidden="true"
                  />
                  <Icon className={cn("h-4 w-4 flex-shrink-0", active && "text-primary")} />
                  <span className={cn("min-w-0 flex-1 max-md:hidden", collapsed && "hidden")}>
                    <span className="block truncate text-[13px] font-medium leading-tight">{label}</span>
                    <span className="block truncate text-[11px] leading-tight text-muted-foreground/70">{hint}</span>
                  </span>
                  <span className={cn("label-mono text-[10px] text-muted-foreground/50 max-md:hidden", collapsed && "hidden", active && "text-primary")}>
                    0{i + 1}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className={cn("mt-auto space-y-2 border-t border-border p-3", collapsed && "px-2")}>
        {!collapsed && (
          <div className="relative overflow-hidden rounded-lg border border-border p-3 max-md:hidden">
            <div
              className="pointer-events-none absolute inset-0 opacity-60"
              style={{ backgroundImage: "radial-gradient(hsl(var(--foreground) / 0.12) 1px, transparent 1px)", backgroundSize: "8px 8px" }}
              aria-hidden="true"
            />
            <p className="label-mono relative flex items-center gap-2 text-[10px] text-muted-foreground">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/60" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-primary" />
              </span>
              Open data
            </p>
            <p className="relative mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
              Sentinel-2, Landsat and Open-Meteo, analysed on demand.
            </p>
          </div>
        )}
        <Link
          to="/home"
          title="Back to the landing page"
          className={cn(
            "flex h-8 w-full items-center gap-2 rounded-md px-2.5 text-[12px] text-muted-foreground transition-colors hover:bg-foreground/[0.04] hover:text-foreground max-md:justify-center max-md:px-0",
            collapsed && "justify-center px-0",
          )}
        >
          <ArrowUpLeft className="h-3.5 w-3.5 flex-shrink-0" />
          <span className={cn("max-md:hidden", collapsed && "hidden")}>Landing page</span>
        </Link>
        <button
          type="button"
          onClick={onToggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="flex h-8 w-full items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-foreground/[0.04] hover:text-foreground max-md:hidden"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>
    </aside>
  );
}

function AccountMenu({
  theme,
  onThemeChange,
}: {
  theme: "light" | "dark";
  onThemeChange: (theme: "light" | "dark") => void;
}) {
  const navigate = useNavigate();
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) {
        toast.error("Unable to load your account");
        return;
      }
      if (active) setUser(data.session?.user ?? null);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const handleSignOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error("Failed to sign out");
      return;
    }
    setOpen(false);
    toast.success("Signed out successfully");
    navigate("/auth");
  };

  if (!user) {
    return (
      <button
        type="button"
        onClick={() => navigate("/auth")}
        className="rounded-full bg-foreground px-3.5 py-1.5 text-xs font-medium text-background transition-opacity hover:opacity-85"
      >
        Sign in
      </button>
    );
  }

  const displayName = user.user_metadata?.full_name || user.email?.split("@")[0] || "Dagawie account";
  const initials = (user.user_metadata?.full_name || user.email || "DI")
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part: string) => part[0])
    .join("")
    .toUpperCase();

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label="Open account menu"
        aria-expanded={open}
        className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground ring-offset-background transition-shadow hover:ring-2 hover:ring-primary/40 hover:ring-offset-2"
      >
        {initials}
      </button>
      {open && (
        <>
          <button type="button" className="fixed inset-0 z-40 cursor-default" aria-label="Close account menu" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-11 z-50 w-64 overflow-hidden rounded-xl border border-border bg-popover shadow-elevated animate-in fade-in-0 zoom-in-95">
            <div className="border-b border-border p-3">
              <p className="truncate text-[13px] font-medium text-foreground">{displayName}</p>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{user.email}</p>
            </div>
            <div className="p-2">
              <p className="label-mono px-1 pb-1.5 pt-1 text-[10px] text-muted-foreground/70">Appearance</p>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
                {(["light", "dark"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onThemeChange(mode)}
                    aria-pressed={theme === mode}
                    className={cn(
                      "flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs capitalize transition-colors",
                      theme === mode ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {mode === "light" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                    {mode}
                  </button>
                ))}
              </div>
            </div>
            <div className="border-t border-border p-2">
              <button
                type="button"
                onClick={handleSignOut}
                className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs text-destructive transition-colors hover:bg-destructive/10"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign out
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function TopBar({
  theme,
  onThemeChange,
}: {
  theme: "light" | "dark";
  onThemeChange: (theme: "light" | "dark") => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const index = NAV_ITEMS.findIndex((item) => item.path === location.pathname);
  const current = index >= 0 ? NAV_ITEMS[index] : null;

  const handleLocationSelect = (place: { name: string; lat: number; lng: number; bounds?: [[number, number], [number, number]] }) => {
    navigate("/dagawitness", { state: { selectedLocation: place } });
  };

  const iconButton =
    "flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground";

  return (
    <header className="glass relative z-30 flex h-14 flex-shrink-0 items-center gap-4 border-b border-border px-4 md:px-5">
      {current && (
        <div className="hidden min-w-0 flex-shrink-0 items-baseline gap-2 lg:flex">
          <span className="label-mono text-[10px] text-primary">0{index + 1}</span>
          <span className="text-[14px] font-semibold tracking-[-0.01em] text-foreground">{current.label}</span>
          <span className="label-mono hidden text-[10px] text-muted-foreground/70 xl:inline">/ {current.hint}</span>
        </div>
      )}
      <div className="min-w-0 max-w-[520px] flex-1 lg:mx-auto">
        <LocationSearch
          onLocationSelect={handleLocationSelect}
          placeholder="Search countries, regions, towns, or basins..."
          className="w-full"
        />
      </div>
      <div className="ml-auto flex flex-shrink-0 items-center gap-1 lg:ml-0">
        <button type="button" onClick={() => navigate("/early-warning")} aria-label="Early warning alerts" title="Early warning alerts" className={iconButton}>
          <Bell className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => navigate("/dagasearch")} aria-label="Open DagaSearch" title="Open DagaSearch" className={iconButton}>
          <MessageCircle className="h-4 w-4" />
        </button>
        <span className="mx-1.5 h-5 w-px bg-border" />
        <AccountMenu theme={theme} onThemeChange={onThemeChange} />
      </div>
    </header>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(sidebarStorageKey) === "true";
  });
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    if (typeof window === "undefined") return "dark";
    return window.localStorage.getItem(themeStorageKey) === "light" ? "light" : "dark";
  });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    window.localStorage.setItem(themeStorageKey, theme);
  }, [theme]);

  // Marks the page as the signed-in workspace; index.css hides the
  // "Built by Lex" signature badge here so it never covers portal controls.
  useEffect(() => {
    document.documentElement.dataset.portal = "true";
    return () => {
      delete document.documentElement.dataset.portal;
    };
  }, []);

  const toggleSidebar = () => {
    setCollapsed((value) => {
      const next = !value;
      window.localStorage.setItem(sidebarStorageKey, String(next));
      return next;
    });
  };

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      <Sidebar collapsed={collapsed} onToggle={toggleSidebar} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar theme={theme} onThemeChange={setTheme} />
        <main className="min-h-0 flex-1 overflow-auto">{children}</main>
      </div>
      <AIAssistant />
      <DemoRecorder />
    </div>
  );
}
