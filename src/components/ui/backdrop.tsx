"use client";
import * as React from "react";

/**
 * The immersive layer behind every screen: drifting aurora blobs, a halftone
 * gradient, film grain, and flowing wire-waves that lean toward the cursor.
 * It also feeds the cursor position to glass panels (--px/--py) and tilts
 * [data-tilt] tiles. All motion stops for prefers-reduced-motion; on phones the
 * waves are lighter and capped at 30fps.
 */
export function Backdrop({ waves = true }: { waves?: boolean }) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  const root = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Pointer events can fire 120+ times a second; each one here reads layout and writes styles
    // (which repaints a backdrop-filtered panel), so coalesce them to one pass per frame.
    let pending: PointerEvent | null = null;
    let frame = 0;
    const apply = () => {
      frame = 0;
      const e = pending;
      pending = null;
      if (!e) return;
      const t = e.target as HTMLElement | null;
      const g = t?.closest?.(".glass") as HTMLElement | null;
      if (g) {
        const r = g.getBoundingClientRect();
        g.style.setProperty("--px", `${e.clientX - r.left}px`);
        g.style.setProperty("--py", `${e.clientY - r.top}px`);
      }
      const tilt = t?.closest?.("[data-tilt]") as HTMLElement | null;
      if (tilt && !reduce && e.pointerType === "mouse") {
        const r = tilt.getBoundingClientRect();
        const nx = (e.clientX - r.left) / r.width - 0.5;
        const ny = (e.clientY - r.top) / r.height - 0.5;
        tilt.style.setProperty("--ry", `${(nx * 3).toFixed(2)}deg`);
        tilt.style.setProperty("--rx", `${(-ny * 3).toFixed(2)}deg`);
      }
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      pending = e;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onOut = (e: PointerEvent) => {
      const tilt = (e.target as HTMLElement | null)?.closest?.("[data-tilt]") as HTMLElement | null;
      if (tilt) { tilt.style.setProperty("--rx", "0deg"); tilt.style.setProperty("--ry", "0deg"); }
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerout", onOut, { passive: true });
    return () => { cancelAnimationFrame(frame); document.removeEventListener("pointermove", onMove); document.removeEventListener("pointerout", onOut); };
  }, []);

  React.useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !waves) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const small = innerWidth < 760;
    const LINES = small ? 16 : 34;
    const STEP = small ? 18 : 10;
    let w = 0, h = 0, raf = 0, last = 0;
    const mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5, active: 0 };
    const dpr = Math.min(devicePixelRatio || 1, small ? 1 : 1.5);

    const resize = () => {
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const onPointer = (e: PointerEvent) => { mouse.tx = e.clientX / innerWidth; mouse.ty = e.clientY / innerHeight; mouse.active = 1; };
    const onLeave = () => { mouse.active = 0; };
    resize();
    addEventListener("resize", resize);
    addEventListener("pointermove", onPointer, { passive: true });
    document.addEventListener("pointerleave", onLeave);

    // Three ribbons, each a bundle of offset sine curves that twist as the index increases.
    const ribbons = [
      { y: 0.62, amp: 0.16, f: 1.3, sp: 0.00007, ph: 0, spread: 0.1, hue: "a" as const },
      { y: 0.5, amp: 0.2, f: 0.9, sp: -0.00005, ph: 2, spread: 0.13, hue: "b" as const },
      { y: 0.74, amp: 0.1, f: 1.9, sp: 0.00009, ph: 4, spread: 0.07, hue: "a" as const },
    ];
    const css = getComputedStyle(document.documentElement);
    // Resolve any CSS colour (oklch, var(), relative colour) to "r g b" by painting one pixel.
    const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const toRgb = (name: string, fallback: string) => {
      const holder = document.createElement("i");
      holder.style.color = `var(${name})`;
      document.body.appendChild(holder);
      const resolved = getComputedStyle(holder).color;
      holder.remove();
      probe.clearRect(0, 0, 1, 1);
      probe.fillStyle = "#000";
      probe.fillStyle = resolved || fallback;
      probe.fillRect(0, 0, 1, 1);
      const d = probe.getImageData(0, 0, 1, 1).data;
      return `${d[0]} ${d[1]} ${d[2]}`;
    };
    let cacheKey = "", wa = "130 70 255", wb = "225 80 255";
    const draw = (t: number) => {
      const dark = document.documentElement.dataset.theme === "dark";
      const key = dark + css.getPropertyValue("--accent-9");
      if (key !== cacheKey) { cacheKey = key; wa = toRgb("--wave-a", "rgb(130 70 255)"); wb = toRgb("--wave-b", "rgb(225 80 255)"); }
      ctx.clearRect(0, 0, w, h);
      mouse.x += (mouse.tx - mouse.x) * 0.03; mouse.y += (mouse.ty - mouse.y) * 0.03;
      // Blobs parallax with the pointer (eased, so they settle slowly when it stops).
      root.current?.style.setProperty("--mx", (mouse.x - 0.5).toFixed(4));
      root.current?.style.setProperty("--my", (mouse.y - 0.5).toFixed(4));
      const mx = mouse.x * w, my = mouse.y * h;
      ctx.lineWidth = 1;
      for (const r of ribbons) {
        const rgb = r.hue === "a" ? wa.split(" ") : wb.split(" ");
        for (let i = 0; i < LINES; i++) {
          const k = i / (LINES - 1);
          const alpha = (dark ? 0.08 : 0.07) + Math.sin(k * Math.PI) * (dark ? 0.3 : 0.2);
          ctx.strokeStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha.toFixed(3)})`;
          ctx.beginPath();
          for (let x = 0; x <= w + STEP; x += STEP) {
            const u = x / w;
            // sp is radians per millisecond: 0.00007 rad/ms is one slow breath every ~90s.
            const phase = t * r.sp + r.ph + k * 1.7 + (mouse.x - 0.5) * 1.6;
            let y = r.y * h
              + Math.sin(u * Math.PI * 2 * r.f + phase) * r.amp * h * (0.55 + 0.45 * Math.sin(u * 3 + r.ph))
              + Math.sin(u * Math.PI * 4.3 + phase * 1.4 + k * 2) * r.amp * h * 0.18
              + (k - 0.5) * r.spread * h * (0.4 + 0.9 * Math.sin(u * Math.PI * r.f + r.ph) ** 2);
            // The cursor pulls nearby lines toward it.
            const dx = x - mx, dy = y - my;
            const d2 = dx * dx + dy * dy, R = 340;
            if (d2 < R * R * 4) y += (-dy * Math.exp(-d2 / (R * R))) * 0.6 * (0.5 + 0.5 * mouse.active);
            x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }
    };
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      if (small && t - last < 33) return;
      last = t;
      draw(t);
    };
    if (reduce) draw(1800); else raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("resize", resize);
      removeEventListener("pointermove", onPointer);
      document.removeEventListener("pointerleave", onLeave);
    };
  }, [waves]);

  return (
    <div className="bd" aria-hidden ref={root}>
      <div className="bd-blob bd-b1" />
      <div className="bd-blob bd-b2" />
      <div className="bd-blob bd-b3" />
      <div className="bd-dots" />
      {waves ? <canvas ref={ref} className="bd-canvas" /> : null}
      <div className="bd-grain" />
      <div className="bd-vignette" />
    </div>
  );
}
