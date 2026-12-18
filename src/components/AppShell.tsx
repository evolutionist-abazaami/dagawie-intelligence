import { useEffect, useState, type ReactNode } from "react";
import {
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
import { useLocation, useNavigate } from "react-router-dom";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import LocationSearch from "@/components/LocationSearch";
import { cn } from "@/lib/utils";
import AIAssistant from "@/components/AIAssistant";
import DemoRecorder from "@/components/DemoRecorder";

const sidebarStorageKey = "dagawie-sidebar-collapsed";
const themeStorageKey = "dagawie-theme";

function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const location = useLocation();
  const navigate = useNavigate();

  const items = [
    { label: "DagaWitness", icon: Map, path: "/dagawitness" },
    { label: "DagaSearch", icon: Search, path: "/dagasearch" },
    { label: "Early Warning", icon: Shield, path: "/early-warning" },
    { label: "Reports", icon: FileText, path: "/dashboard" },
    { label: "Analytics", icon: BarChart3, path: "/analytics" },
  ];

  return (
    <aside
      className={cn(
        "flex h-full flex-shrink-0 flex-col overflow-hidden border-r border-gray-200 bg-white transition-[width] duration-200 dark:border-white/10 dark:bg-[#111923]",
        collapsed ? "w-[60px]" : "w-[220px] max-md:w-[60px]",
      )}
    >
      <div className="flex h-12 flex-shrink-0 items-center gap-2.5 overflow-hidden border-b border-gray-200 px-4 dark:border-white/10 max-md:justify-center max-md:px-2">
        <img src="/dagawie-logo.jpg" alt="Dagawie Intelligence" className="h-7 w-7 flex-shrink-0 rounded-full" />
        <span className={cn("whitespace-nowrap text-[14px] font-semibold text-gray-900 dark:text-white", collapsed && "hidden")}>
          Dagawie Intelligence
        </span>
      </div>

      <nav className="flex-shrink-0 px-2 pt-4">
        <p className={cn("mb-2 px-2 text-[10px] font-medium uppercase tracking-[0.12em] text-gray-400 dark:text-slate-500", collapsed && "hidden")}>
          Workspace
        </p>
        {items.map(({ label, icon: Icon, path }) => {
          const active = location.pathname === path;
          return (
            <button
              key={path}
              type="button"
              title={label}
              aria-current={active ? "page" : undefined}
              onClick={() => navigate(path)}
              className={cn(
                "mb-1 flex w-full items-center gap-2.5 rounded-md border px-2.5 py-2 text-[13px] transition-colors max-md:justify-center max-md:px-0",
                active
                  ? "border-cyan-500/20 bg-cyan-500/10 text-cyan-700 dark:border-cyan-400/20 dark:bg-cyan-400/10 dark:text-cyan-300"
                  : "border-transparent text-gray-600 hover:bg-gray-100 hover:text-gray-950 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white",
              )}
            >
              <Icon className="h-4 w-4 flex-shrink-0" />
              <span className={cn("flex-1 text-left max-md:hidden", collapsed && "hidden")}>{label}</span>
            </button>
          );
        })}
      </nav>

      <div className={cn("mt-auto border-t border-gray-200 p-3 dark:border-white/10", collapsed && "px-2")}>
        {!collapsed && (
          <div className="mb-3 rounded-md bg-gray-50 p-3 dark:bg-white/[0.03] max-md:hidden">
            <p className="text-[11px] font-medium text-gray-700 dark:text-slate-300">Dagawie Intelligence</p>
            <p className="mt-1 text-[10px] leading-relaxed text-gray-500 dark:text-slate-500">
              On-demand satellite comparisons (service setup required), AI-assisted search, and manually refreshed weather monitoring
            </p>
          </div>
        )}
        <button
          type="button"
          onClick={onToggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="flex h-8 w-full items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-slate-500 dark:hover:bg-white/5 dark:hover:text-white"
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
        className="rounded-md bg-cyan-700 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-cyan-600 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400"
      >
        Sign in
      </button>
    );
  }

  const initials = (user.email || "DI").slice(0, 2).toUpperCase();
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label="Open account menu"
        aria-expanded={open}
        className="flex h-8 w-8 items-center justify-center rounded-full border border-cyan-500/20 bg-cyan-500/10 text-[11px] font-semibold text-cyan-700 dark:text-cyan-300"
      >
        {initials}
      </button>
      {open && (
        <>
          <button type="button" className="fixed inset-0 z-40 cursor-default" aria-label="Close account menu" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-10 z-50 w-56 rounded-lg border border-gray-200 bg-white p-2 shadow-xl dark:border-white/10 dark:bg-[#18222e]">
            <div className="border-b border-gray-100 px-2 pb-2 dark:border-white/10">
              <p className="truncate text-xs font-medium text-gray-900 dark:text-white">{user.user_metadata?.full_name || "Dagawie account"}</p>
              <p className="mt-0.5 truncate text-[11px] text-gray-500 dark:text-slate-400">{user.email}</p>
            </div>
            <div className="flex gap-1 border-b border-gray-100 py-2 dark:border-white/10">
              <button
                type="button"
                onClick={() => onThemeChange("light")}
                className={cn("flex flex-1 items-center justify-center gap-1.5 rounded px-2 py-1.5 text-xs", theme === "light" ? "bg-cyan-50 text-cyan-800 dark:bg-cyan-400/10 dark:text-cyan-300" : "text-gray-500 hover:bg-gray-50 dark:text-slate-400 dark:hover:bg-white/5")}
              >
                <Sun className="h-3.5 w-3.5" /> Light
              </button>
              <button
                type="button"
                onClick={() => onThemeChange("dark")}
                className={cn("flex flex-1 items-center justify-center gap-1.5 rounded px-2 py-1.5 text-xs", theme === "dark" ? "bg-cyan-50 text-cyan-800 dark:bg-cyan-400/10 dark:text-cyan-300" : "text-gray-500 hover:bg-gray-50 dark:text-slate-400 dark:hover:bg-white/5")}
              >
                <Moon className="h-3.5 w-3.5" /> Dark
              </button>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="mt-1 flex w-full items-center gap-2 rounded px-2 py-2 text-left text-xs text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-400/10"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </button>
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

  const handleLocationSelect = (place: { name: string; lat: number; lng: number; bounds?: [[number, number], [number, number]] }) => {
    navigate("/dagawitness", { state: { selectedLocation: place } });
  };

  return (
    <header className="flex h-12 flex-shrink-0 items-center gap-3 border-b border-gray-200 bg-white px-4 dark:border-white/10 dark:bg-[#111923]">
      <div className="min-w-0 max-w-[560px] flex-1">
        <LocationSearch
          onLocationSelect={handleLocationSelect}
          placeholder="Search countries, regions, towns, or basins..."
          className="w-full"
        />
      </div>
      <div className="ml-auto flex flex-shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => navigate("/early-warning")}
          aria-label="Early warning alerts"
          title="Early warning alerts"
          className="flex h-8 w-8 items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
        >
          <Bell className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => navigate("/dagasearch")}
          aria-label="Open DagaSearch"
          title="Open DagaSearch"
          className="flex h-8 w-8 items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
        >
          <MessageCircle className="h-4 w-4" />
        </button>
        <span className="mx-1 h-5 w-px bg-gray-200 dark:bg-white/10" />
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

  const toggleSidebar = () => {
    setCollapsed((value) => {
      const next = !value;
      window.localStorage.setItem(sidebarStorageKey, String(next));
      return next;
    });
  };

  return (
    <div className="flex h-screen overflow-hidden bg-gray-50 text-gray-900 dark:bg-[#0b1118] dark:text-slate-100">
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
