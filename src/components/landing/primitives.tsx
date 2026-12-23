import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** True once the element has scrolled into view (and stays true). */
export function useInView<T extends Element>(options: IntersectionObserverInit = { threshold: 0.15 }) {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || inView) return;
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setInView(true);
        io.disconnect();
      }
    }, options);
    io.observe(el);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView]);
  return [ref, inView] as const;
}

/** Fades and lifts its children into place on first view. */
export function Reveal({
  children,
  className,
  delay = 0,
  as: Tag = "div",
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  as?: "div" | "li" | "section" | "p" | "h2" | "h3" | "span";
}) {
  const [ref, inView] = useInView<HTMLElement>();
  const style: CSSProperties = { transitionDelay: `${delay}ms` };
  return (
    <Tag
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ref={ref as any}
      style={style}
      className={cn(
        "transition-[opacity,transform,filter] duration-[1200ms] ease-[cubic-bezier(.16,1,.3,1)]",
        inView ? "translate-y-0 opacity-100 blur-0" : "translate-y-3 opacity-0 blur-[2px]",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

/** Scroll progress (0 to 1) of an element through the viewport. */
export function useScrollProgress<T extends HTMLElement>(start = 0.85, end = 0.25) {
  const ref = useRef<T>(null);
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight;
      const from = vh * start;
      const to = vh * end - rect.height;
      const p = (from - rect.top) / (from - to);
      setProgress(Math.max(0, Math.min(1, p)));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [start, end]);
  return [ref, progress] as const;
}

/** A paragraph whose words light up one by one as it scrolls past. */
export function ScrollWords({ text, className }: { text: string; className?: string }) {
  const [ref, progress] = useScrollProgress<HTMLParagraphElement>(0.9, 0.45);
  const words = text.split(" ");
  const lit = progress * words.length;
  return (
    <p ref={ref} className={className} aria-label={text}>
      {words.map((word, i) => (
        <span
          key={`${word}-${i}`}
          aria-hidden="true"
          className="transition-opacity duration-300"
          style={{ opacity: Math.max(0.12, Math.min(1, lit - i + 0.6)) }}
        >
          {word}{" "}
        </span>
      ))}
    </p>
  );
}

/** Cycles through words in place. */
export function RotatingWord({ words, interval = 2200, className }: { words: string[]; interval?: number; className?: string }) {
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState(true);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => {
      setShown(false);
      window.setTimeout(() => {
        setIndex((i) => (i + 1) % words.length);
        setShown(true);
      }, 380);
    }, interval);
    return () => window.clearInterval(id);
  }, [words.length, interval]);
  return (
    <span
      className={cn("inline-block transition-[opacity,transform] duration-[380ms]", shown ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0", className)}
      aria-live="off"
    >
      {words[index]}
    </span>
  );
}

/** An endless horizontal band of items. */
export function Marquee({ items, className }: { items: string[]; className?: string }) {
  const row = (hidden: boolean) => (
    <ul className="flex shrink-0 items-center gap-12 pr-12 md:gap-20 md:pr-20" aria-hidden={hidden || undefined}>
      {items.map((item) => (
        <li key={item} className="flex items-center gap-12 whitespace-nowrap md:gap-20">
          <span>{item}</span>
          <span className="h-1 w-1 bg-current opacity-40" />
        </li>
      ))}
    </ul>
  );
  return (
    <div
      className={cn("group relative flex overflow-hidden", className)}
      style={{
        maskImage: "linear-gradient(90deg, transparent, #000 12%, #000 88%, transparent)",
        WebkitMaskImage: "linear-gradient(90deg, transparent, #000 12%, #000 88%, transparent)",
      }}
    >
      <div className="flex w-max animate-marquee group-hover:[animation-play-state:paused]">
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
}

/** Drag-to-compare slider for two co-registered images. */
export function BeforeAfter({
  before,
  after,
  beforeLabel,
  afterLabel,
  alt,
  className,
}: {
  before: string;
  after: string;
  beforeLabel: string;
  afterLabel: string;
  alt: string;
  className?: string;
}) {
  const [split, setSplit] = useState(50);
  const boxRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const [touched, setTouched] = useState(false);

  // Sweep once on first view so it is obvious the image is interactive.
  const [viewRef, inView] = useInView<HTMLDivElement>({ threshold: 0.5 });
  useEffect(() => {
    if (!inView || touched || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / 2200);
      setSplit(50 + Math.sin(t * Math.PI * 2) * 28 * (1 - t));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [inView, touched]);

  const setFromClient = (clientX: number) => {
    const box = boxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    setSplit(Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100)));
  };

  return (
    <div ref={viewRef} className={className}>
      <div
        ref={boxRef}
        className="relative aspect-[4/3] w-full cursor-ew-resize select-none overflow-hidden bg-neutral-900"
        style={{ touchAction: "pan-y" }}
        onPointerDown={(e) => {
          dragging.current = true;
          setTouched(true);
          (e.target as Element).setPointerCapture?.(e.pointerId);
          setFromClient(e.clientX);
        }}
        onPointerMove={(e) => dragging.current && setFromClient(e.clientX)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      >
        <img src={after} alt={`${alt}, ${afterLabel}`} className="absolute inset-0 h-full w-full object-cover" draggable={false} loading="lazy" />
        <img
          src={before}
          alt={`${alt}, ${beforeLabel}`}
          className="absolute inset-0 h-full w-full object-cover"
          style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
          draggable={false}
          loading="lazy"
        />
        <div className="pointer-events-none absolute inset-y-0 w-px bg-white/90" style={{ left: `${split}%` }}>
          <div className="absolute left-1/2 top-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/50 bg-black/40 text-white backdrop-blur-md">
            <span className="font-mono text-[11px]">⟷</span>
          </div>
        </div>
        <span className="label-mono pointer-events-none absolute left-3 top-3 bg-black/55 px-2 py-1 text-white backdrop-blur">{beforeLabel}</span>
        <span className="label-mono pointer-events-none absolute right-3 top-3 bg-black/55 px-2 py-1 text-white backdrop-blur">{afterLabel}</span>
      </div>
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round(split)}
        onChange={(e) => {
          setTouched(true);
          setSplit(Number(e.target.value));
        }}
        aria-label={`Compare ${beforeLabel} and ${afterLabel}`}
        className="sr-only"
      />
    </div>
  );
}

/** Team portrait: grayscale, colour on hover, monogram if the photo is missing. */
export function Portrait({ src, name, className }: { src: string; name: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  // First and last name only, skipping titles and middle initials.
  const parts = name
    .replace(/^(Prof|Dr|Mr|Mrs|Ms)\.?\s+/i, "")
    .split(/\s+/)
    .filter((part) => part && !/^[A-Z]\.$/.test(part));
  const initials = `${parts[0]?.[0] ?? ""}${parts.length > 1 ? parts[parts.length - 1][0] : ""}`.toUpperCase();
  return (
    <div className={cn("relative overflow-hidden bg-neutral-900", className)}>
      {!failed ? (
        <img
          src={src}
          alt={name}
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover object-[50%_20%] grayscale transition-[filter,transform] duration-700 ease-[cubic-bezier(.16,1,.3,1)] group-hover:scale-[1.03] group-hover:grayscale-0"
        />
      ) : (
        <div
          className="flex h-full w-full items-center justify-center"
          style={{
            backgroundImage: "radial-gradient(rgba(245,243,238,0.16) 1px, transparent 1px)",
            backgroundSize: "10px 10px",
          }}
          role="img"
          aria-label={`${name} (photo coming soon)`}
        >
          <span className="text-[22vw] font-semibold leading-none tracking-[-0.04em] text-white/90 md:text-[120px]">{initials}</span>
        </div>
      )}
    </div>
  );
}
