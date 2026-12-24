import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { User } from "@supabase/supabase-js";
import { ArrowRight, ArrowUpRight, Menu, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import DotGlobe from "@/components/landing/DotGlobe";
import {
  BeforeAfter,
  Marquee,
  Portrait,
  Reveal,
  RotatingWord,
  ScrollWords,
  useScrollProgress,
} from "@/components/landing/primitives";
import { cn } from "@/lib/utils";

const NAV = [
  { id: "platform", label: "Platform" },
  { id: "method", label: "Method" },
  { id: "evidence", label: "Evidence" },
  { id: "team", label: "Team" },
];

const HOTSPOTS = [
  { lat: 5.95, lon: -1.95, label: "Offin River, GH" },
  { lat: 13.1, lon: 14.4 },
  { lat: -1.2, lon: 33.1 },
  { lat: 30.6, lon: 31.2 },
  { lat: -17.9, lon: 25.9 },
];

const SOURCES = [
  "Sentinel-2 L2A",
  "Landsat Collection 2",
  "Earth Search STAC",
  "Microsoft Planetary Computer",
  "Open-Meteo",
  "Google Gemini",
  "MapLibre GL",
  "OpenStreetMap",
  "Esri World Imagery",
];

const PRODUCTS = [
  {
    name: "DagaWitness",
    meta: ["Sentinel-2 · Landsat", "Two dates", "Up to 50 km²"],
    title: "See what changed, and where.",
    body: "Draw an area anywhere in Africa and pick two dates. Dagawie finds cloud-masked scenes, computes five spectral indices for each, and maps the difference over your area with full scene provenance.",
    href: "/dagawitness",
    cta: "Open DagaWitness",
  },
  {
    name: "DagaSearch",
    meta: ["AI assistant", "Plain language", "Field photos"],
    title: "Ask the land a question.",
    body: "Describe a concern in your own words and get structured context, next steps and the data sources worth checking. Upload a field photo for an AI description of what it shows.",
    href: "/dagasearch",
    cta: "Open DagaSearch",
  },
  {
    name: "Early Warning",
    meta: ["Open-Meteo", "Your thresholds", "Alerts"],
    title: "Know before it floods.",
    body: "Pull current weather for key African locations, set your own rainfall, temperature and soil-moisture thresholds, and raise alerts the moment they are crossed.",
    href: "/early-warning",
    cta: "Open Early Warning",
  },
  {
    name: "Reports",
    meta: ["PDF", "Share links", "GIS export"],
    title: "Evidence you can hand over.",
    body: "Turn any analysis into a PDF report, share a read-only link with partners, or export the results to GIS formats for your own maps and models.",
    href: "/dashboard",
    cta: "Open Reports",
  },
];

const INDICES = [
  ["NDVI", "Vegetation vigour", "(NIR − Red) / (NIR + Red)"],
  ["NDWI", "Surface water", "(Green − NIR) / (Green + NIR)"],
  ["NDMI", "Vegetation moisture", "(NIR − SWIR1) / (NIR + SWIR1)"],
  ["NBR", "Burn severity", "(NIR − SWIR2) / (NIR + SWIR2)"],
  ["NDBI", "Built-up land", "(SWIR1 − NIR) / (SWIR1 + NIR)"],
];

const TEAM = [
  {
    name: "Prof. Amos T. Kabo-Bah",
    role: "Principal Investigator",
    photo: "/team/amos-kabo-bah.jpg",
    bio: "Leads the research behind Dagawie. He sets the questions the platform exists to answer and the standard of evidence it holds itself to.",
  },
  {
    name: "Malex Abazaami",
    role: "Technical Lead",
    photo: "/team/malex-abazaami.jpg",
    bio: "Builds the platform end to end: the satellite analysis service, the AI integrations, and the portal you sign in to.",
  },
];

function formatCoord(value: number, pos: string, neg: string, pad: number) {
  const hemi = value >= 0 ? pos : neg;
  return `${Math.abs(value).toFixed(1).padStart(pad, "0")}°${hemi}`;
}

function useActiveSection(ids: string[]) {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const els = ids.map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const best = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (best) setActive(best.target.id);
      },
      { rootMargin: "-45% 0px -45% 0px", threshold: [0, 0.01] },
    );
    els.forEach((el) => io.observe(el));
    const onTop = () => window.scrollY < window.innerHeight * 0.6 && setActive(null);
    window.addEventListener("scroll", onTop, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onTop);
    };
  }, [ids]);
  return active;
}

function Header({ user }: { user: User | null }) {
  const active = useActiveSection(NAV.map((n) => n.id));
  const [open, setOpen] = useState(false);
  const portal = user ? "/dagawitness" : "/auth";

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 top-0 z-40 h-28 bg-gradient-to-b from-black/90 via-black/45 to-transparent" />
      <header className="fixed inset-x-0 top-0 z-50 px-5 pt-5 md:px-8 md:pt-7">
        <div className="flex items-center justify-between gap-6">
          <a href="#top" className="flex items-center gap-2.5" aria-label="Dagawie Intelligence home">
            <img src="/dagawie-logo.jpg" alt="" className="h-7 w-7 rounded-full grayscale-[0.2]" />
            <span className="whitespace-nowrap text-[13px] font-semibold uppercase tracking-[0.02em] text-white">
              Dagawie<span className="mx-[3px] inline-block h-[5px] w-[5px] -translate-y-[2px] rounded-full bg-[#c8f169]" />
              <span className="hidden sm:inline">Intelligence</span>
            </span>
          </a>

          <nav className="absolute left-1/2 hidden -translate-x-1/2 lg:block" aria-label="Main">
            <ul className="flex items-center gap-7">
              {NAV.map((item, i) => (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    className={cn(
                      "label-mono flex items-baseline gap-1.5 transition-colors",
                      active === item.id ? "text-white" : "text-white/50 hover:text-white",
                    )}
                  >
                    {item.label}
                    <span className={cn("text-[9px]", active === item.id ? "text-[#c8f169]" : "text-white/30")}>0{i + 1}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="flex items-center gap-2">
            {!user && (
              <Link to="/auth" className="label-mono hidden px-3 py-2 text-white/60 transition-colors hover:text-white sm:block">
                Sign in
              </Link>
            )}
            <Link
              to={portal}
              className="group inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-white/15 bg-white/[0.08] px-4 py-2 text-[13px] font-medium text-white backdrop-blur-xl transition-colors hover:bg-white hover:text-black"
            >
              {user ? "Open portal" : "Get access"}
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <button
              type="button"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.08] text-white backdrop-blur-xl lg:hidden"
              onClick={() => setOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <div
        className={cn(
          "fixed inset-0 z-[60] flex flex-col bg-black/95 px-5 pt-5 backdrop-blur-xl transition-opacity duration-300 lg:hidden",
          open ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        aria-hidden={!open}
      >
        <div className="flex justify-end">
          <button
            type="button"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 text-white"
            onClick={() => setOpen(false)}
            aria-label="Close menu"
            tabIndex={open ? 0 : -1}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <ul className="mt-16 space-y-2">
          {NAV.map((item, i) => (
            <li key={item.id} className="border-b border-white/10">
              <a
                href={`#${item.id}`}
                onClick={() => setOpen(false)}
                tabIndex={open ? 0 : -1}
                className="flex items-baseline justify-between py-4 text-4xl font-semibold uppercase tracking-[-0.02em] text-white"
              >
                {item.label}
                <span className="label-mono text-white/40">0{i + 1}</span>
              </a>
            </li>
          ))}
        </ul>
        <Link
          to={portal}
          tabIndex={open ? 0 : -1}
          className="mt-10 inline-flex items-center justify-center gap-2 rounded-full bg-white px-6 py-4 text-sm font-semibold text-black"
        >
          {user ? "Open portal" : "Sign in or create an account"} <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </>
  );
}

function Hero({ user }: { user: User | null }) {
  const coordRef = useRef<HTMLSpanElement>(null);
  const [scrollY, setScrollY] = useState(0);

  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        setScrollY(window.scrollY);
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  // Written straight to the DOM: this fires every frame.
  const onView = useCallback((lat: number, lon: number) => {
    if (coordRef.current) {
      coordRef.current.textContent = `${formatCoord(lat, "N", "S", 4)}  ${formatCoord(lon, "E", "W", 5)}`;
    }
  }, []);

  const vh = typeof window === "undefined" ? 800 : window.innerHeight;
  const fade = Math.max(0, 1 - scrollY / (vh * 0.9));

  return (
    <section id="top" className="relative h-[100svh] min-h-[620px] overflow-hidden">
      <div
        className="absolute inset-0"
        style={{ transform: `translate3d(0, ${scrollY * 0.35}px, 0) scale(${1 + scrollY / vh / 6})`, opacity: 0.25 + fade * 0.75 }}
      >
        <DotGlobe className="h-full w-full" hotspots={HOTSPOTS} onView={onView} scale={0.44} />
      </div>

      <div className="pointer-events-none absolute inset-0 flex flex-col justify-end px-5 pb-8 md:px-8 md:pb-10" style={{ opacity: fade }}>
        <h1 className="flex flex-col font-semibold uppercase leading-[0.86] tracking-[-0.035em] text-white [text-shadow:0_0_80px_#000] md:flex-row md:items-end md:justify-between">
          <span className="block text-[clamp(52px,10.5vw,184px)]">From orbit</span>
          <span className="block self-end text-[clamp(52px,10.5vw,184px)] md:self-auto">to evidence</span>
        </h1>

        <div className="mt-6 grid items-end gap-5 md:mt-8 md:grid-cols-3">
          <p className="label-mono hidden text-white/45 md:block">
            <span className="block text-white/30">View centre</span>
            <span ref={coordRef} className="whitespace-pre text-white/70">04.0°N  017.0°E</span>
          </p>
          <p className="label-mono text-white/75 md:text-center">
            <span className="block">Satellite change detection</span>
            <span className="block">AI field intelligence</span>
            <span className="block">Early warning, built for Africa</span>
          </p>
          {/* md:pr leaves the bottom-right corner free for the "Built by Lex" signature badge */}
          <div className="pointer-events-auto flex items-center gap-3 md:justify-end md:pr-[150px]">
            <span className="label-mono hidden text-white/35 xl:inline">Drag the globe</span>
            <Link
              to={user ? "/dagawitness" : "/auth"}
              className="group inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-[13px] font-semibold text-black transition-colors hover:bg-[#c8f169]"
            >
              {user ? "Open the portal" : "Start an analysis"}
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

function Intro() {
  return (
    <section className="relative px-5 py-28 md:px-8 md:py-48">
      <div className="grid gap-12 md:grid-cols-12">
        <div className="md:col-span-8 md:col-start-1">
          <ScrollWords
            className="text-[clamp(28px,4vw,60px)] font-medium leading-[1.05] tracking-[-0.025em] text-white"
            text="Africa's land is changing faster than it can be surveyed. Dagawie turns free, open satellite archives into local evidence, measured, mapped and explained, so the people who manage land and water can see change early and act on it."
          />
        </div>
        <div className="label-mono flex flex-col justify-end gap-8 text-white/45 md:col-span-3 md:col-start-10">
          <p>
            <span className="block text-white/30">For</span>
            <RotatingWord
              className="text-white"
              words={["Researchers", "District planners", "Water managers", "Conservation NGOs", "Students"]}
            />
          </p>
          <p>
            <span className="block text-white/30">With</span>
            <span className="text-white">Free and open Earth observation</span>
          </p>
          <p>
            <span className="block text-white/30">From</span>
            <span className="text-white">UWSE, Ghana</span>
          </p>
        </div>
      </div>
    </section>
  );
}

function Sources() {
  return (
    <section aria-labelledby="sources-label" className="border-y border-white/10 py-8 md:py-10">
      <h2 id="sources-label" className="label-mono mb-6 px-5 text-white/40 md:px-8">
        Built on open data and open tools
      </h2>
      <Marquee items={SOURCES} className="label-mono text-[13px] text-white/70 md:text-[15px]" />
    </section>
  );
}

function Platform() {
  const [listRef, progress] = useScrollProgress<HTMLOListElement>(0.6, 0.55);
  return (
    <section id="platform" className="relative px-5 py-28 md:px-8 md:py-44">
      <div className="mb-20 flex items-end justify-between gap-6 md:mb-32">
        <Reveal as="h2" className="text-[clamp(40px,6vw,104px)] font-semibold uppercase leading-[0.9] tracking-[-0.035em] text-white">
          One platform,
          <br />
          four instruments
        </Reveal>
        <span className="label-mono hidden text-white/40 md:block">01 / Platform</span>
      </div>

      <ol ref={listRef} className="relative ml-3 md:ml-[calc(33.333%-1px)]">
        {/* The orbit: a hairline that fills as you scroll, with a satellite riding it. */}
        <span className="absolute -left-px top-0 h-full w-px bg-white/10" aria-hidden="true" />
        <span
          className="absolute -left-px top-0 w-px bg-gradient-to-b from-[#c8f169]/0 via-[#c8f169]/70 to-[#c8f169]"
          style={{ height: `${progress * 100}%` }}
          aria-hidden="true"
        />
        <span
          className="absolute -left-[9px] flex h-[18px] w-[18px] items-center justify-center"
          style={{ top: `calc(${progress * 100}% - 9px)` }}
          aria-hidden="true"
        >
          <span className="absolute h-full w-full animate-ping-slow rounded-full bg-[#c8f169]/40" />
          <span className="h-2 w-2 rotate-45 bg-[#c8f169]" />
        </span>

        {PRODUCTS.map((p, i) => {
          const lit = progress >= (i + 0.15) / PRODUCTS.length;
          return (
            <li key={p.name} className="relative pb-24 pl-8 last:pb-4 md:pb-40 md:pl-16">
              <span
                className={cn(
                  "absolute -left-[5px] top-2 h-[9px] w-[9px] rounded-full border transition-colors duration-500",
                  lit ? "border-[#c8f169] bg-[#c8f169]" : "border-white/30 bg-black",
                )}
                aria-hidden="true"
              />
              <Reveal>
                <div className="label-mono mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-white/45">
                  <span className={cn("transition-colors", lit ? "text-[#c8f169]" : "text-white/60")}>0{i + 1}</span>
                  <span className="text-white">{p.name}</span>
                  {p.meta.map((m) => (
                    <span key={m} className="flex items-center gap-3">
                      <span className="h-px w-3 bg-white/25" />
                      {m}
                    </span>
                  ))}
                </div>
                <h3 className="max-w-3xl text-[clamp(32px,4.6vw,76px)] font-semibold leading-[0.95] tracking-[-0.03em] text-white">{p.title}</h3>
                <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-white/60 md:text-lg">{p.body}</p>
                <Link to={p.href} className="group mt-8 inline-flex items-center gap-2 border-b border-white/25 pb-1 text-sm font-medium text-white transition-colors hover:border-[#c8f169] hover:text-[#c8f169]">
                  {p.cta}
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </Reveal>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Method() {
  const steps = [
    ["Choose an area", "Search for a place or draw a polygon on the map, anywhere on the continent."],
    ["Measure change", "Cloud-masked Sentinel-2 or Landsat scenes are found for both dates and five indices computed for each."],
    ["Interpret and act", "Read the mapped change, ask the assistant for context, export a report, then confirm on the ground."],
  ];
  return (
    <section id="method" className="relative border-t border-white/10 px-5 py-28 md:px-8 md:py-44">
      <div className="mb-16 flex items-end justify-between gap-6 md:mb-24">
        <Reveal as="h2" className="text-[clamp(40px,6vw,104px)] font-semibold uppercase leading-[0.9] tracking-[-0.035em] text-white">
          Open data in,
          <br />
          local evidence out
        </Reveal>
        <span className="label-mono hidden text-white/40 md:block">02 / Method</span>
      </div>

      <div className="grid gap-px overflow-hidden border border-white/10 bg-white/10 md:grid-cols-3">
        {steps.map(([title, body], i) => (
          <Reveal key={title} delay={i * 120} className="flex min-h-[280px] flex-col justify-between bg-black p-6 md:min-h-[360px] md:p-8">
            <span className="text-[clamp(72px,9vw,150px)] font-semibold leading-none tracking-[-0.05em] text-white/[0.12]">0{i + 1}</span>
            <div>
              <h3 className="text-2xl font-semibold tracking-[-0.02em] text-white md:text-3xl">{title}</h3>
              <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-white/55">{body}</p>
            </div>
          </Reveal>
        ))}
      </div>

      <div className="mt-24 md:mt-32">
        <div className="mb-6 flex items-baseline justify-between">
          <h3 className="label-mono text-white/40">Spectral indices, computed per pixel</h3>
          <span className="label-mono hidden text-white/30 sm:block">10 m Sentinel-2 · 30 m Landsat</span>
        </div>
        <div className="border-t border-white/15">
          {INDICES.map(([code, name, formula], i) => (
            <Reveal
              key={code}
              delay={i * 60}
              className="group grid grid-cols-[64px_1fr] items-baseline gap-x-6 gap-y-1 border-b border-white/10 py-5 transition-colors hover:bg-white/[0.03] md:grid-cols-[120px_1fr_1fr] md:py-7"
            >
              <span className="label-mono text-white/35">0{i + 1}</span>
              <span className="text-[clamp(28px,3.4vw,52px)] font-semibold leading-none tracking-[-0.03em] text-white transition-colors group-hover:text-[#c8f169]">
                {code} <span className="ml-2 align-middle text-base font-normal tracking-normal text-white/50 md:text-lg">{name}</span>
              </span>
              <span className="col-start-2 font-mono text-[13px] text-white/45 md:col-start-auto md:text-right md:text-sm">{formula}</span>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function Evidence() {
  return (
    <section id="evidence" className="relative border-t border-white/10 px-5 py-28 md:px-8 md:py-44">
      <div className="mb-16 flex items-end justify-between gap-6 md:mb-24">
        <Reveal as="h2" className="text-[clamp(40px,6vw,104px)] font-semibold uppercase leading-[0.9] tracking-[-0.035em] text-white">
          Averages
          <br />
          can mislead
        </Reveal>
        <span className="label-mono hidden text-white/40 md:block">03 / Evidence</span>
      </div>

      <div className="grid gap-10 lg:grid-cols-12 lg:gap-8">
        <Reveal className="lg:col-span-8">
          <BeforeAfter
            before="/landing/offin-2017.webp"
            after="/landing/offin-2025.webp"
            beforeLabel="27 Jan 2017"
            afterLabel="04 Feb 2025"
            alt="Sentinel-2 true colour image of the Offin River south of Dunkwa-on-Offin, Ghana"
          />
          <p className="label-mono mt-4 flex flex-wrap justify-between gap-2 text-white/35">
            <span>Sentinel-2 L2A · true colour</span>
            <span>Offin River, south of Dunkwa-on-Offin, Ghana</span>
          </p>
        </Reveal>

        <div className="flex flex-col justify-between gap-10 lg:col-span-4">
          <Reveal delay={120}>
            <p className="text-xl leading-snug tracking-[-0.01em] text-white md:text-2xl">
              Drag across the river. The pale scars that follow its channels in 2025 are surface mining, and they are plain to see.
            </p>
            <p className="mt-5 text-[15px] leading-relaxed text-white/55">
              Yet the mean NDVI over the whole area went up. One number hid the damage. That is why Dagawie maps where change happened, not just how much, and asks you to confirm it on the ground.
            </p>
          </Reveal>
          <dl className="grid grid-cols-3 gap-px border border-white/10 bg-white/10 lg:grid-cols-1">
            {[
              ["29.4", "km²", "Area analysed"],
              ["+0.105", "", "Mean NDVI change"],
              ["8", "yrs", "Between scenes"],
            ].map(([value, unit, label], i) => (
              <Reveal key={label} delay={200 + i * 100} className="flex flex-col bg-black p-4 md:p-6">
                <dt className="label-mono order-2 mt-2 text-white/40">{label}</dt>
                <dd className="text-[clamp(26px,3.2vw,48px)] font-semibold leading-none tracking-[-0.03em] text-white">
                  {value}
                  {unit && <span className="ml-1 text-sm font-normal text-white/50">{unit}</span>}
                </dd>
              </Reveal>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}

function Statement() {
  return (
    <section className="relative overflow-hidden border-t border-white/10 px-5 py-36 md:px-8 md:py-56">
      <div className="pointer-events-none absolute inset-0 opacity-50">
        <DotGlobe className="h-full w-full" interactive={false} satellites={false} focus={{ lat: -8, lon: 22 }} spin={0.02} scale={0.62} />
      </div>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.2),#000_75%)]" />
      <div className="relative mx-auto max-w-5xl text-center">
        <ScrollWords
          className="text-[clamp(34px,5.4vw,88px)] font-semibold uppercase leading-[0.95] tracking-[-0.03em] text-white"
          text="Measure first. Explain honestly. Then decide."
        />
        <p className="label-mono mt-10 text-white/40">The standard Dagawie holds itself to</p>
      </div>
    </section>
  );
}

function Team() {
  return (
    <section id="team" className="relative border-t border-white/10 px-5 py-28 md:px-8 md:py-44">
      <div className="mb-16 flex items-end justify-between gap-6 md:mb-24">
        <Reveal as="h2" className="text-[clamp(40px,6vw,104px)] font-semibold uppercase leading-[0.9] tracking-[-0.035em] text-white">
          The team
        </Reveal>
        <span className="label-mono hidden text-white/40 md:block">04 / Team</span>
      </div>

      <ul className="grid gap-16 md:grid-cols-2 md:gap-8 lg:grid-cols-12">
        {TEAM.map((member, i) => (
          <Reveal as="li" key={member.name} delay={i * 140} className={cn("group lg:col-span-5", i === 1 && "lg:col-start-8 lg:mt-40")}>
            <Portrait src={member.photo} name={member.name} className="aspect-[4/5] w-full" />
            <div className="mt-6 flex items-start justify-between gap-4 border-t border-white/15 pt-5">
              <div>
                <h3 className="text-2xl font-semibold tracking-[-0.02em] text-white md:text-3xl">{member.name}</h3>
                <p className="label-mono mt-2 text-[#c8f169]">{member.role}</p>
              </div>
              <span className="label-mono text-white/35">0{i + 1}</span>
            </div>
            <p className="mt-4 max-w-md text-[15px] leading-relaxed text-white/55">{member.bio}</p>
          </Reveal>
        ))}
      </ul>
    </section>
  );
}

function Closing({ user }: { user: User | null }) {
  return (
    <section className="relative overflow-hidden border-t border-white/10 px-5 pb-16 pt-32 md:px-8 md:pt-48">
      <Reveal className="flex flex-col items-start gap-10 md:flex-row md:items-end md:justify-between">
        <h2 className="text-[clamp(48px,9vw,168px)] font-semibold uppercase leading-[0.86] tracking-[-0.04em] text-white">
          Watch the
          <br />
          land change
        </h2>
        <div className="flex flex-col items-start gap-4 md:items-end">
          <span className="label-mono flex items-center gap-2 text-white/50">
            <span className="h-1.5 w-1.5 rounded-full bg-[#c8f169]" /> Access open · Sign up with email
          </span>
          <Link
            to={user ? "/dagawitness" : "/auth"}
            className="group inline-flex items-center gap-3 rounded-full bg-white px-8 py-5 text-[15px] font-semibold text-black transition-colors hover:bg-[#c8f169]"
          >
            {user ? "Open the portal" : "Get started"}
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </Link>
        </div>
      </Reveal>
    </section>
  );
}

function Footer() {
  return (
    <footer className="relative overflow-hidden border-t border-white/10 px-5 pt-10 md:px-8">
      <div className="grid gap-8 text-white/50 md:grid-cols-4">
        <p className="label-mono">
          <span className="block text-white/30">Platform</span>
          <Link to="/dagawitness" className="block py-1 hover:text-white">DagaWitness</Link>
          <Link to="/dagasearch" className="block py-1 hover:text-white">DagaSearch</Link>
          <Link to="/early-warning" className="block py-1 hover:text-white">Early Warning</Link>
        </p>
        <p className="label-mono">
          <span className="block text-white/30">Account</span>
          <Link to="/auth" className="block py-1 hover:text-white">Sign in</Link>
          <Link to="/dashboard" className="block py-1 hover:text-white">Reports</Link>
        </p>
        <p className="label-mono">
          <span className="block text-white/30">Home</span>
          <span className="block py-1">University College of Water Science and Engineering</span>
          <span className="block py-1">Supported by Esri Ghana</span>
        </p>
        <p className="label-mono text-white/35 md:text-right">
          Results support decisions and field validation. They are not official UNCCD or LDN indicators.
        </p>
      </div>
      <div className="label-mono mt-12 flex flex-wrap items-center justify-between gap-3 text-white/30">
        <span>© {new Date().getFullYear()} Dagawie Intelligence</span>
        <a href="#top" className="inline-flex items-center gap-1 hover:text-white">
          Back to top <ArrowUpRight className="h-3 w-3" />
        </a>
      </div>
      <p
        className="pointer-events-none mt-6 select-none whitespace-nowrap text-center text-[20.5vw] font-semibold uppercase leading-[0.74] tracking-[-0.06em] text-white/[0.07]"
        aria-hidden="true"
      >
        Dagawie
      </p>
    </footer>
  );
}

const Home = () => {
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setUser(session?.user ?? null));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const prev = root.style.scrollBehavior;
    root.style.scrollBehavior = "smooth";
    root.style.backgroundColor = "#000";
    return () => {
      root.style.scrollBehavior = prev;
      root.style.backgroundColor = "";
    };
  }, []);

  return (
    <div className="min-h-screen overflow-x-clip bg-black font-sans text-[#f5f3ee] antialiased selection:bg-[#c8f169] selection:text-black">
      <Header user={user} />
      <main>
        <Hero user={user} />
        <Sources />
        <Intro />
        <Platform />
        <Method />
        <Evidence />
        <Statement />
        <Team />
        <Closing user={user} />
      </main>
      <Footer />
    </div>
  );
};

export default Home;
