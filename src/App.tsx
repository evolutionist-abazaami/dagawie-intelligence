import { Component, lazy, ReactNode, Suspense, useEffect, useState } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

const Navigation = lazy(() => import("./components/Navigation"));
const AppShell = lazy(() => import("./components/AppShell"));
const AIAssistant = lazy(() => import("./components/AIAssistant"));
const DemoRecorder = lazy(() => import("./components/DemoRecorder"));
const Home = lazy(() => import("./pages/Home"));
const DagaWitness = lazy(() => import("./pages/DagaWitness"));
const DagaSearch = lazy(() => import("./pages/DagaSearch"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Analytics = lazy(() => import("./pages/Analytics"));
const Auth = lazy(() => import("./pages/Auth"));
const EarlyWarning = lazy(() => import("./pages/EarlyWarning"));
const SharedReport = lazy(() => import("./pages/SharedReport"));
const NotFound = lazy(() => import("./pages/NotFound"));

class ErrorBoundary extends Component<{ children: ReactNode }, { error?: Error }> {
  constructor(props: { children: ReactNode }) {
    super(props)
    this.state = {}
  }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: { componentStack: string }) {
    console.error("App error:", error, info.componentStack)
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-8">
          <div className="max-w-xl rounded-lg border border-red-500/40 bg-red-50 p-8">
            <h1 className="text-2xl font-bold text-red-700">Something went wrong</h1>
            <p className="mt-4 text-sm text-red-600">
              An unexpected error occurred while rendering the app. Check the browser
              console for details.
            </p>
            <pre className="mt-4 max-h-64 overflow-auto rounded bg-white p-4 text-xs text-red-700">
              {String(this.state.error)}
            </pre>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

const queryClient = new QueryClient();

function RootRoute() {
  const [status, setStatus] = useState<"loading" | "signed-in" | "signed-out" | "error">("loading");

  useEffect(() => {
    let active = true;
    let authEventReceived = false;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active || authEventReceived) return;
      if (error) {
        toast.error("Unable to load your session");
        setStatus("error");
        return;
      }
      setStatus(data.session ? "signed-in" : "signed-out");
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      authEventReceived = true;
      setStatus(session ? "signed-in" : "signed-out");
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  if (status === "loading") {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 bg-background px-6 text-center">
        <p className="text-sm text-muted-foreground">Your session could not be loaded. Please sign in again.</p>
        <a href="/auth" className="text-sm font-medium text-primary hover:underline">Go to sign in</a>
      </div>
    );
  }

  if (status === "signed-in") {
    return <AppShell><DagaWitness /></AppShell>;
  }

  return (
    <div className="min-h-screen bg-background">
      <Navigation />
      <main>
        <Home />
      </main>
      <AIAssistant />
      <DemoRecorder />
    </div>
  );
}

const App = () => (
  <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <Suspense fallback={(
            <div className="flex min-h-screen items-center justify-center bg-background">
              <Loader2 className="h-7 w-7 animate-spin text-primary" />
            </div>
          )}>
            <Routes>
              <Route path="/shared/:shareId" element={<SharedReport />} />
              <Route path="/" element={<RootRoute />} />
              <Route path="/auth" element={<Auth />} />
              <Route path="/dagawitness" element={<AppShell><DagaWitness /></AppShell>} />
              <Route path="/dagasearch" element={<AppShell><DagaSearch /></AppShell>} />
              <Route path="/dashboard" element={<AppShell><Dashboard /></AppShell>} />
              <Route path="/analytics" element={<AppShell><Analytics /></AppShell>} />
              <Route path="/early-warning" element={<AppShell><EarlyWarning /></AppShell>} />
              <Route path="*" element={<AppShell><NotFound /></AppShell>} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  </ErrorBoundary>
)

export default App;
