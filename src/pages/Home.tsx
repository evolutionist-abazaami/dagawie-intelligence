import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { User } from "@supabase/supabase-js";
import { ArrowDown, ArrowRight, Search, Shield, Satellite, CloudRain } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import MapLibreMap from "@/components/MapLibreMap";

const AFRICA_CENTER: [number, number] = [5.5, 20];

const features = [
  {
    icon: Satellite,
    title: "Satellite Index Comparison",
    description: "Compare two dates of cloud-masked Sentinel-2 or Landsat imagery for any area up to 50 km². Get measured NDVI, NDWI, NDMI, NBR and NDBI change, mapped over the area, with full scene provenance.",
    label: "DagaWitness",
    href: "/dagawitness",
    accent: "text-cyan-400 bg-cyan-400/10 border-cyan-400/20",
  },
  {
    icon: Search,
    title: "AI Environmental Assistant",
    description: "Ask environmental questions in plain language and get structured context, next steps and data sources to check, plus AI descriptions of field photos.",
    label: "DagaSearch",
    href: "/dagasearch",
    accent: "text-violet-400 bg-violet-400/10 border-violet-400/20",
  },
  {
    icon: CloudRain,
    title: "Early Warning Thresholds",
    description: "Pull current Open-Meteo weather for key African locations, set your own rainfall, temperature or soil-moisture thresholds, and raise alerts when they are crossed.",
    label: "Early Warning",
    href: "/early-warning",
    accent: "text-emerald-400 bg-emerald-400/10 border-emerald-400/20",
  },
];

const Home = () => {
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => subscription.unsubscribe();
  }, []);

  const workspaceLink = user ? "/dagawitness" : "/auth";

  return (
    <div className="overflow-x-hidden bg-background text-foreground">
      <section className="relative flex min-h-[680px] h-screen flex-col items-center justify-center overflow-hidden bg-[#0a0c12]">
        <div className="pointer-events-none absolute inset-0 opacity-80">
          <MapLibreMap center={AFRICA_CENTER} zoom={3.2} className="h-full w-full" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-[rgba(10,12,18,0.78)] via-[rgba(10,12,18,0.58)] to-[rgba(10,12,18,0.94)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_50%_at_50%_60%,rgba(59,130,246,0.16),transparent)]" />

        <div className="relative z-10 mx-auto max-w-4xl px-6 pt-12 text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 backdrop-blur-sm">
            <Satellite className="h-3.5 w-3.5 text-white/70" />
            <span className="text-xs font-medium tracking-wide text-white/70">AI + Earth observation for land and climate</span>
          </div>
          <h1 className="mb-6 text-[40px] font-bold leading-[1.05] tracking-tight text-white sm:text-[52px] md:text-[68px]">
            <span className="text-gradient">Geospatial Intelligence</span>
            <br className="hidden sm:block" /> for Africa
          </h1>
          <p className="mx-auto mb-10 max-w-2xl text-base leading-relaxed text-white/65 sm:text-lg md:text-xl">
            Turn free, open satellite data into timely, local evidence. Track vegetation, water and land change, flag climate-related risks, and support land degradation neutrality monitoring across Africa.
          </p>
          <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              to={workspaceLink}
              className="group inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-6 py-3.5 text-sm font-semibold text-slate-950 shadow-[0_0_30px_rgba(34,211,238,0.2)] transition-all hover:scale-[1.02] hover:bg-cyan-400"
            >
              <Shield className="h-4 w-4" />
              {user ? "Launch DagaWitness" : "Sign in to start"}
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to={user ? "/dagasearch" : "/dagawitness"}
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-6 py-3.5 text-sm font-medium text-white/80 transition-colors hover:border-white/35 hover:bg-white/5 hover:text-white"
            >
              {user ? "Try DagaSearch" : "Explore the map"}
            </Link>
          </div>
        </div>

        <a href="#features" className="absolute bottom-8 z-10 flex flex-col items-center gap-2 text-white/40 transition-colors hover:text-white/70">
          <span className="text-[10px] uppercase tracking-[0.2em]">Scroll to explore</span>
          <ArrowDown className="h-4 w-4" />
        </a>
      </section>

      <section id="features" className="px-6 py-20 md:py-28">
        <div className="mx-auto max-w-6xl">
          <div className="mb-12 text-center md:mb-16">
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-primary">Dagawie Intelligence</p>
            <h2 className="text-3xl font-bold tracking-tight md:text-5xl">
              Observe. Understand. <span className="text-gradient">Act early.</span>
            </h2>
          </div>
          <div className="grid gap-5 md:grid-cols-3">
            {features.map(({ icon: Icon, title, description, label, href, accent }) => (
              <article key={title} className="group relative overflow-hidden rounded-2xl border border-border bg-card p-7 transition-all hover:-translate-y-1 hover:bg-accent/20">
                <div className="absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent" />
                <div className={`mb-5 flex h-11 w-11 items-center justify-center rounded-xl border ${accent}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mb-3 text-xl font-semibold">{title}</h3>
                <p className="mb-6 min-h-[72px] text-sm leading-relaxed text-muted-foreground">{description}</p>
                <Link to={href} className="inline-flex items-center gap-1.5 text-sm font-medium text-primary transition-all group-hover:gap-2.5">
                  {label} <ArrowRight className="h-4 w-4" />
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="how-it-works" className="border-y border-border bg-card/50 px-6 py-20 md:py-24">
        <div className="mx-auto max-w-6xl">
          <div className="mb-12 text-center">
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-primary">How it works</p>
            <h2 className="text-3xl font-bold tracking-tight md:text-4xl">From open data to local evidence</h2>
          </div>
          <div className="grid gap-8 md:grid-cols-3">
            {[
              ["01", "Choose an area", "Search for a place or draw an area on the map, anywhere in Africa."],
              ["02", "Measure change", "Dagawie finds cloud-free Sentinel-2 or Landsat scenes and computes spectral indices for both dates."],
              ["03", "Interpret and act", "Review the mapped change, ask the AI assistant for context, export a PDF report, and confirm on the ground."],
            ].map(([number, title, description]) => (
              <div key={number} className="relative border-l border-border pl-5">
                <span className="mb-4 block font-mono text-sm text-primary">{number}</span>
                <h3 className="mb-2 text-lg font-semibold">{title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="px-6 py-20 md:py-28">
        <div className="mx-auto max-w-5xl rounded-3xl border border-white/10 bg-gradient-hero px-6 py-12 text-center shadow-glow sm:px-12 md:py-16">
          <Satellite className="mx-auto mb-5 h-10 w-10 text-white/80" />
          <h2 className="mb-4 text-3xl font-bold text-white md:text-4xl">Environmental intelligence, built for Africa.</h2>
          <p className="mx-auto mb-8 max-w-2xl text-sm leading-relaxed text-white/70 md:text-base">
            Developed at the University College of Water Science and Engineering (UWSE) with support from Esri Ghana, using free and open Earth observation data. Results support decisions and field validation; they are not official UNCCD/LDN indicators.
          </p>
          <Link to={workspaceLink} className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-3 text-sm font-semibold text-slate-900 transition-colors hover:bg-cyan-50">
            {user ? "Open your workspace" : "Get started"}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <footer className="border-t border-border px-6 py-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 text-xs text-muted-foreground sm:flex-row">
          <span>Dagawie Intelligence</span>
          <span>AI-powered geospatial intelligence for Africa</span>
        </div>
      </footer>
    </div>
  );
};

export default Home;
