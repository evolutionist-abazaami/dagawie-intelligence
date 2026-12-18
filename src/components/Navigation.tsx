import { Link, useLocation, useNavigate } from "react-router-dom";
import { Moon, Sun, User, LogOut, Menu, X, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useState, useEffect } from "react";
import dagawieLogo from "@/assets/dagawie-logo.png";
import { supabase } from "@/integrations/supabase/client";
import { User as SupabaseUser } from "@supabase/supabase-js";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";

const Navigation = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    if (typeof window === "undefined") return "dark";
    return window.localStorage.getItem("dagawie-theme") === "light" ? "light" : "dark";
  });
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    // Get initial session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
    });

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    window.localStorage.setItem("dagawie-theme", theme);
  }, [theme]);

  const toggleTheme = () => {
    const newTheme = theme === "light" ? "dark" : "light";
    setTheme(newTheme);
    
    if (newTheme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  };

  const handleSignOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error("Failed to sign out");
    } else {
      toast.success("Signed out successfully");
      navigate("/auth");
    }
  };

  const isActive = (path: string) => location.pathname === path;

  if (location.pathname === "/") {
    return (
      <nav className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-[#0a0c12]/65 text-white backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <img src={dagawieLogo} alt="Dagawie Intelligence" className="h-8 w-8 rounded-md" />
            <span className="text-[15px] font-semibold tracking-tight">Dagawie Intelligence</span>
          </Link>
          <div className="hidden items-center gap-8 md:flex">
            <a href="#features" className="text-sm text-white/65 transition-colors hover:text-white">Features</a>
            <a href="#how-it-works" className="text-sm text-white/65 transition-colors hover:text-white">How it works</a>
          </div>
          <div className="flex items-center gap-3">
            <Link to={user ? "/dagawitness" : "/auth"} className="text-sm text-white/70 transition-colors hover:text-white">
              {user ? "Open workspace" : "Sign in"}
            </Link>
            <Link
              to={user ? "/dagawitness" : "/auth"}
              className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-slate-950 transition-colors hover:bg-cyan-400"
            >
              Get started
            </Link>
          </div>
        </div>
      </nav>
    );
  }

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 bg-gradient-hero/70 backdrop-blur-xl border-b border-border shadow-glow">
      <div className="container mx-auto px-4 lg:px-6 py-4">
        <div className="flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 lg:gap-3 group">
            <img 
              src={dagawieLogo} 
              alt="Dagawie Intelligence Logo" 
              className="h-10 w-10 lg:h-12 lg:w-12 rounded-full shadow-elevated transition-transform group-hover:scale-105"
            />
            <span className="text-xl lg:text-2xl font-bold bg-gradient-hero bg-clip-text text-transparent">
              Dagawie Intelligence
            </span>
          </Link>

          {/* Desktop Navigation */}
          <div className="hidden lg:flex items-center gap-6">
            <Link
              to="/dagawitness"
              className={`text-sm font-medium transition-colors hover:text-primary ${
                isActive("/dagawitness")
                  ? "text-primary"
                  : "text-muted-foreground"
              }`}
            >
              DagaWitness
            </Link>
            <Link
              to="/dagasearch"
              className={`text-sm font-medium transition-colors hover:text-primary ${
                isActive("/dagasearch")
                  ? "text-primary"
                  : "text-muted-foreground"
              }`}
            >
              DagaSearch
            </Link>
            {user && (
              <>
                <Link
                  to="/dashboard"
                  className={`text-sm font-medium transition-colors hover:text-primary ${
                    isActive("/dashboard")
                      ? "text-primary"
                      : "text-muted-foreground"
                  }`}
                >
                  Dashboard
                </Link>
                <Link
                  to="/analytics"
                  className={`text-sm font-medium transition-colors hover:text-primary ${
                    isActive("/analytics")
                      ? "text-primary"
                      : "text-muted-foreground"
                  }`}
                >
                  Analytics
                </Link>
                <Link
                  to="/early-warning"
                  className={`text-sm font-medium transition-colors hover:text-primary flex items-center gap-1 ${
                    isActive("/early-warning")
                      ? "text-primary"
                      : "text-muted-foreground"
                  }`}
                >
                  <Shield className="h-3.5 w-3.5" />
                  Early Warning
                </Link>
              </>
            )}
            
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              className="rounded-full"
            >
              {theme === "light" ? (
                <Moon className="h-5 w-5" />
              ) : (
                <Sun className="h-5 w-5" />
              )}
            </Button>

            {user ? (
              <div className="flex items-center gap-3">
                <span className="text-sm text-muted-foreground hidden md:inline">
                  {user.email}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleSignOut}
                  className="gap-2"
                >
                  <LogOut className="h-4 w-4" />
                  <span className="hidden sm:inline">Sign Out</span>
                </Button>
              </div>
            ) : (
              <Link to="/auth">
                <Button variant="default" className="bg-gradient-ocean hover:opacity-90 gap-2">
                  <User className="h-4 w-4" />
                  Sign In
                </Button>
              </Link>
            )}
          </div>

          {/* Mobile Menu */}
          <div className="lg:hidden flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              className="rounded-full"
            >
              {theme === "light" ? (
                <Moon className="h-5 w-5" />
              ) : (
                <Sun className="h-5 w-5" />
              )}
            </Button>

            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-[300px]">
                <div className="flex flex-col gap-6 mt-8">
                  <Link
                    to="/dagawitness"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`text-base font-medium transition-colors hover:text-primary ${
                      isActive("/dagawitness")
                        ? "text-primary"
                        : "text-muted-foreground"
                    }`}
                  >
                    DagaWitness
                  </Link>
                  <Link
                    to="/dagasearch"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`text-base font-medium transition-colors hover:text-primary ${
                      isActive("/dagasearch")
                        ? "text-primary"
                        : "text-muted-foreground"
                    }`}
                  >
                    DagaSearch
                  </Link>
                  {user && (
                    <>
                      <Link
                        to="/dashboard"
                        onClick={() => setMobileMenuOpen(false)}
                        className={`text-base font-medium transition-colors hover:text-primary ${
                          isActive("/dashboard")
                            ? "text-primary"
                            : "text-muted-foreground"
                        }`}
                      >
                        Dashboard
                      </Link>
                      <Link
                        to="/analytics"
                        onClick={() => setMobileMenuOpen(false)}
                        className={`text-base font-medium transition-colors hover:text-primary ${
                          isActive("/analytics")
                            ? "text-primary"
                            : "text-muted-foreground"
                        }`}
                      >
                        Analytics
                      </Link>
                      <Link
                        to="/early-warning"
                        onClick={() => setMobileMenuOpen(false)}
                        className={`text-base font-medium transition-colors hover:text-primary flex items-center gap-1.5 ${
                          isActive("/early-warning")
                            ? "text-primary"
                            : "text-muted-foreground"
                        }`}
                      >
                        <Shield className="h-4 w-4" />
                        Early Warning
                      </Link>
                    </>
                  )}
                  
                  <div className="border-t border-border pt-6">
                    {user ? (
                      <div className="space-y-4">
                        <p className="text-sm text-muted-foreground">{user.email}</p>
                        <Button
                          variant="outline"
                          onClick={() => {
                            handleSignOut();
                            setMobileMenuOpen(false);
                          }}
                          className="w-full gap-2"
                        >
                          <LogOut className="h-4 w-4" />
                          Sign Out
                        </Button>
                      </div>
                    ) : (
                      <Link to="/auth" onClick={() => setMobileMenuOpen(false)}>
                        <Button variant="default" className="w-full bg-gradient-ocean hover:opacity-90 gap-2">
                          <User className="h-4 w-4" />
                          Sign In
                        </Button>
                      </Link>
                    )}
                  </div>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </div>
    </nav>
  );
};

export default Navigation;
