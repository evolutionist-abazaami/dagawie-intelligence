import { useEffect } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

// Keep this page in step with what the satellite analysis service actually computes.
// Add a row here whenever a new index or imagery source goes live.
const INDICES = [
  ["NDVI", "Vegetation vigour", "(NIR − Red) / (NIR + Red)"],
  ["NDWI", "Surface water", "(Green − NIR) / (Green + NIR)"],
  ["NDMI", "Vegetation moisture", "(NIR − SWIR1) / (NIR + SWIR1)"],
  ["NBR", "Burn severity", "(NIR − SWIR2) / (NIR + SWIR2)"],
  ["NDBI", "Built-up land", "(SWIR1 − NIR) / (SWIR1 + NIR)"],
];

const IMAGERY = [
  ["Sentinel-2 L2A", "ESA Copernicus", "10 m"],
  ["Landsat Collection 2", "NASA / USGS", "30 m"],
];

const SERVICES = [
  ["Earth Search STAC", "Scene search"],
  ["Microsoft Planetary Computer", "Scene search and access"],
  ["Open-Meteo", "Weather and climate context"],
  ["Google Gemini", "AI assistant and photo descriptions"],
  ["OpenStreetMap", "Base map and place search"],
  ["Esri World Imagery", "Base imagery"],
];

function Table({ title, rows }: { title: string; rows: string[][] }) {
  return (
    <section className="mt-16 md:mt-24">
      <h2 className="label-mono mb-6 text-white/40">{title}</h2>
      <div className="border-t border-white/15">
        {rows.map(([a, b, c]) => (
          <div
            key={a}
            className="grid grid-cols-1 gap-1 border-b border-white/10 py-5 md:grid-cols-[1fr_1fr_1fr] md:items-baseline md:py-6"
          >
            <span className="text-2xl font-semibold tracking-[-0.02em] text-white md:text-3xl">{a}</span>
            <span className="text-white/55">{b}</span>
            {c && <span className="font-mono text-[13px] text-white/45 md:text-right md:text-sm">{c}</span>}
          </div>
        ))}
      </div>
    </section>
  );
}

const Methods = () => {
  useEffect(() => {
    const root = document.documentElement;
    root.style.backgroundColor = "#000";
    document.title = "Data and methods · Dagawie Intelligence";
    return () => {
      root.style.backgroundColor = "";
    };
  }, []);

  return (
    <div className="min-h-screen bg-black px-5 pb-24 pt-10 font-sans text-[#f5f3ee] antialiased md:px-8">
      <Link to="/home" className="label-mono inline-flex items-center gap-2 text-white/50 hover:text-white">
        <ArrowLeft className="h-3 w-3" /> Dagawie
      </Link>

      <h1 className="mt-16 text-[clamp(40px,6vw,104px)] font-semibold uppercase leading-[0.9] tracking-[-0.035em] text-white md:mt-24">
        Data and methods
      </h1>
      <p className="mt-6 max-w-2xl text-[17px] leading-relaxed text-white/60">
        What Dagawie computes today and where the data comes from. The platform keeps adding indices and imagery
        sources, and this page lists what is currently live.
      </p>

      <Table title="Spectral indices, computed per pixel" rows={INDICES} />
      <Table title="Satellite imagery" rows={IMAGERY} />
      <Table title="Services and tools" rows={SERVICES} />

      <p className="label-mono mt-16 max-w-2xl text-white/35">
        Results support decisions and field validation. They are not official UNCCD or LDN indicators.
      </p>
    </div>
  );
};

export default Methods;
