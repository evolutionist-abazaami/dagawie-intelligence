import { useEffect, useRef } from "react";
import landPoints from "@/assets/landing/globe-points.json";

/*
  A dotted Earth drawn on a 2D canvas: land sampled on a Fibonacci sphere
  (Africa tinted), a faint shell of ocean dots for volume, satellites on
  near-polar orbits, and pulsing hotspots. Drag to rotate, with inertia.
*/

type Hotspot = { lat: number; lon: number; label?: string };

type Props = {
  className?: string;
  /** Longitude and latitude the globe faces at rest, in degrees. */
  focus?: { lat: number; lon: number };
  interactive?: boolean;
  satellites?: boolean;
  hotspots?: Hotspot[];
  /** Radians per second of idle spin. */
  spin?: number;
  /** Globe radius as a share of the smaller canvas side. */
  scale?: number;
  /** Called with the coordinates at the centre of the view. */
  onView?: (lat: number, lon: number) => void;
};

const DEG = Math.PI / 180;

function toVec(lat: number, lon: number): [number, number, number] {
  const la = lat * DEG;
  const lo = lon * DEG;
  return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
}

// Decode the packed [lat*10, lon*10, isAfrica, ...] array once per module.
const LAND = (() => {
  const raw = landPoints as number[];
  const n = raw.length / 3;
  const xyz = new Float32Array(n * 3);
  const africa = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const [x, y, z] = toVec(raw[i * 3] / 10, raw[i * 3 + 1] / 10);
    xyz[i * 3] = x;
    xyz[i * 3 + 1] = y;
    xyz[i * 3 + 2] = z;
    africa[i] = raw[i * 3 + 2];
  }
  return { n, xyz, africa };
})();

const OCEAN = (() => {
  const n = 1400;
  const xyz = new Float32Array(n * 3);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const t = golden * i;
    xyz[i * 3] = Math.cos(t) * r;
    xyz[i * 3 + 1] = y;
    xyz[i * 3 + 2] = Math.sin(t) * r;
  }
  return { n, xyz };
})();

// Near-polar, sun-synchronous style orbits (inclination ~98°) at a few phases.
const ORBITS = [
  { incl: 98.6 * DEG, node: 20 * DEG, speed: 0.22, phase: 0, radius: 1.16 },
  { incl: 98.2 * DEG, node: 200 * DEG, speed: 0.22, phase: Math.PI, radius: 1.16 },
  { incl: 63 * DEG, node: 110 * DEG, speed: 0.15, phase: 1.3, radius: 1.3 },
];

function orbitPoint(o: (typeof ORBITS)[number], angle: number): [number, number, number] {
  // Circle in the orbital plane, inclined about X, then rotated to its node about Y.
  const x0 = Math.cos(angle);
  const z0 = Math.sin(angle);
  const y1 = -z0 * Math.sin(o.incl);
  const z1 = z0 * Math.cos(o.incl);
  const x2 = x0 * Math.cos(o.node) + z1 * Math.sin(o.node);
  const z2 = -x0 * Math.sin(o.node) + z1 * Math.cos(o.node);
  return [x2 * o.radius, y1 * o.radius, z2 * o.radius];
}

export default function DotGlobe({
  className,
  focus = { lat: 4, lon: 17 },
  interactive = true,
  satellites = true,
  hotspots = [],
  spin = 0.035,
  scale = 0.42,
  onView,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onViewRef = useRef(onView);
  onViewRef.current = onView;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const hot = hotspots.map((h) => ({ ...h, v: toVec(h.lat, h.lon) }));

    // View state: yaw spins about the polar axis, pitch tilts toward the viewer.
    let yaw = -focus.lon * DEG;
    let pitch = focus.lat * DEG;
    let vYaw = 0;
    let vPitch = 0;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let lastMove = 0;
    let idleSince = performance.now();

    let width = 0;
    let height = 0;
    let dpr = 1;
    let frame = 0;
    let visible = true;
    let last = performance.now();
    let clock = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!frame) draw();
    };

    const project = (x: number, y: number, z: number) => {
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const x1 = x * cy + z * sy;
      const z1 = -x * sy + z * cy;
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);
      const y2 = y * cp - z1 * sp;
      const z2 = y * sp + z1 * cp;
      return [x1, y2, z2] as const;
    };

    const draw = () => {
      const R = Math.min(width, height) * scale;
      const cx = width / 2;
      const cy = height / 2;
      ctx.clearRect(0, 0, width, height);
      if (R <= 0) return;

      // Soft atmosphere behind the limb.
      const glow = ctx.createRadialGradient(cx, cy, R * 0.82, cx, cy, R * 1.45);
      glow.addColorStop(0, "rgba(200, 241, 105, 0.07)");
      glow.addColorStop(0.45, "rgba(200, 241, 105, 0.025)");
      glow.addColorStop(1, "rgba(200, 241, 105, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(cx - R * 1.5, cy - R * 1.5, R * 3, R * 3);

      const dot = Math.max(1, R / 230);

      // Ocean shell: barely there, gives the sphere its volume.
      for (let i = 0; i < OCEAN.n; i++) {
        const [x, y, z] = project(OCEAN.xyz[i * 3], OCEAN.xyz[i * 3 + 1], OCEAN.xyz[i * 3 + 2]);
        const a = z > 0 ? 0.05 + z * 0.07 : 0.025;
        ctx.fillStyle = `rgba(245, 243, 238, ${a})`;
        const s = dot * 0.8;
        ctx.fillRect(cx + x * R - s / 2, cy - y * R - s / 2, s, s);
      }

      // Land, back hemisphere first so the front reads on top.
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < LAND.n; i++) {
          const [x, y, z] = project(LAND.xyz[i * 3], LAND.xyz[i * 3 + 1], LAND.xyz[i * 3 + 2]);
          if ((pass === 0) !== (z < 0)) continue;
          const isAfrica = LAND.africa[i] === 1;
          let a: number;
          let s: number;
          if (z < 0) {
            a = isAfrica ? 0.12 : 0.06;
            s = dot * 0.9;
          } else {
            const depth = 0.35 + z * 0.65;
            a = isAfrica ? 0.55 + depth * 0.45 : 0.18 + depth * 0.5;
            s = dot * (1.15 + z * 0.75);
          }
          ctx.fillStyle = isAfrica ? `rgba(200, 241, 105, ${a})` : `rgba(245, 243, 238, ${a})`;
          ctx.fillRect(cx + x * R - s / 2, cy - y * R - s / 2, s, s);
        }
      }

      // Hotspots: a pulsing ring where analyses have been run.
      for (let h = 0; h < hot.length; h++) {
        const [x, y, z] = project(hot[h].v[0], hot[h].v[1], hot[h].v[2]);
        if (z < 0.08) continue;
        const px = cx + x * R;
        const py = cy - y * R;
        const pulse = ((clock * 0.45 + h * 0.37) % 1 + 1) % 1;
        ctx.strokeStyle = `rgba(226, 115, 61, ${(1 - pulse) * 0.9 * z})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(px, py, 3 + pulse * R * 0.07, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = `rgba(240, 140, 80, ${0.95 * z})`;
        ctx.fillRect(px - 2, py - 2, 4, 4);
        if (hot[h].label && z > 0.35 && width > 520) {
          ctx.strokeStyle = `rgba(245, 243, 238, ${0.35 * z})`;
          ctx.beginPath();
          ctx.moveTo(px + 6, py - 6);
          ctx.lineTo(px + 34, py - 34);
          ctx.lineTo(px + 52, py - 34);
          ctx.stroke();
          ctx.fillStyle = `rgba(245, 243, 238, ${0.8 * z})`;
          ctx.font = "500 10px 'Geist Mono Variable', ui-monospace, monospace";
          ctx.fillText(hot[h].label.toUpperCase(), px + 58, py - 31);
        }
      }

      // Satellites with orbit traces, hidden where the planet occludes them.
      if (satellites) {
        for (const o of ORBITS) {
          const head = o.phase + clock * o.speed;
          ctx.lineWidth = 1;
          const segs = 120;
          for (let k = 0; k < segs; k++) {
            const a0 = (k / segs) * Math.PI * 2;
            const a1 = ((k + 1) / segs) * Math.PI * 2;
            const p0 = orbitPoint(o, a0);
            const p1 = orbitPoint(o, a1);
            const [x0, y0, z0] = project(...p0);
            const [x1, y1, z1] = project(...p1);
            const behind = z0 < 0 && x0 * x0 + y0 * y0 < 1;
            if (behind) continue;
            // Fade the trail behind the satellite's head.
            let d = (head - a0) % (Math.PI * 2);
            if (d < 0) d += Math.PI * 2;
            const trail = Math.max(0, 1 - d / 1.4);
            const alpha = 0.06 + trail * 0.5;
            ctx.strokeStyle = `rgba(245, 243, 238, ${alpha})`;
            ctx.beginPath();
            ctx.moveTo(cx + x0 * R, cy - y0 * R);
            ctx.lineTo(cx + x1 * R, cy - y1 * R);
            ctx.stroke();
          }
          const [sx, sy, sz] = project(...orbitPoint(o, head));
          if (!(sz < 0 && sx * sx + sy * sy < 1)) {
            const px = cx + sx * R;
            const py = cy - sy * R;
            ctx.fillStyle = "rgba(200, 241, 105, 0.22)";
            ctx.beginPath();
            ctx.arc(px, py, 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#f5f3ee";
            ctx.fillRect(px - 2.5, py - 1, 5, 2);
            ctx.fillStyle = "#c8f169";
            ctx.fillRect(px - 7, py - 0.75, 3.5, 1.5);
            ctx.fillRect(px + 3.5, py - 0.75, 3.5, 1.5);
          }
        }
      }
    };

    const tick = (now: number) => {
      frame = 0;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!reduceMotion) clock += dt;

      if (!dragging) {
        yaw += vYaw * dt;
        pitch += vPitch * dt;
        const damp = Math.pow(0.04, dt);
        vYaw *= damp;
        vPitch *= damp;
        if (!reduceMotion && now - idleSince > 1200) {
          yaw += spin * dt;
          // Ease the tilt back toward the resting latitude.
          pitch += (focus.lat * DEG - pitch) * Math.min(1, dt * 0.6);
        }
      }
      pitch = Math.max(-1.1, Math.min(1.1, pitch));

      draw();
      if (onViewRef.current) {
        const lon = ((((-yaw / DEG) % 360) + 540) % 360) - 180;
        onViewRef.current(pitch / DEG, lon);
      }
      if (visible && (!reduceMotion || dragging || Math.abs(vYaw) > 0.001)) {
        frame = requestAnimationFrame(tick);
      }
    };

    const start = () => {
      if (!frame && visible) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    };

    const onDown = (e: PointerEvent) => {
      if (!interactive) return;
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      lastMove = performance.now();
      vYaw = 0;
      vPitch = 0;
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = "grabbing";
      start();
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const now = performance.now();
      const dt = Math.max(0.008, (now - lastMove) / 1000);
      const R = Math.min(width, height) * scale || 1;
      const dYaw = (e.clientX - lastX) / R;
      const dPitch = (e.clientY - lastY) / R;
      yaw += dYaw;
      pitch += dPitch;
      vYaw = dYaw / dt;
      vPitch = dPitch / dt;
      lastX = e.clientX;
      lastY = e.clientY;
      lastMove = now;
      idleSince = now;
    };
    const onUp = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      idleSince = performance.now();
      if (performance.now() - lastMove > 80) {
        vYaw = 0;
        vPitch = 0;
      }
      vYaw = Math.max(-4, Math.min(4, vYaw));
      vPitch = Math.max(-4, Math.min(4, vPitch));
      canvas.style.cursor = "grab";
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
      start();
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && document.visibilityState === "visible";
      if (visible) start();
    });
    io.observe(canvas);
    const onVisibility = () => {
      visible = document.visibilityState === "visible";
      if (visible) start();
    };
    document.addEventListener("visibilitychange", onVisibility);

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);

    resize();
    start();

    return () => {
      if (frame) cancelAnimationFrame(frame);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
    };
    // Hotspots and focus are read once per mount; callers pass stable values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interactive, satellites, spin, scale]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{ cursor: interactive ? "grab" : "default", touchAction: "pan-y" }}
      aria-hidden="true"
    />
  );
}
