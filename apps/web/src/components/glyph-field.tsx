"use client";
import { useEffect, useRef } from "react";

const CELL = 15; // px between letters
const RADIUS = 120; // px around the pointer that lights up
const CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+-=<>#$%*";

/**
 * A faint field of letters behind the CHRONOS chat. Letters near the pointer light up in the theme's accent
 * colour and fade out slowly behind it. While CHRONOS is thinking, letters slowly change.
 *
 * Built to stay cheap: the dim letters are drawn once to an offscreen canvas; each frame only copies that
 * and draws the few lit letters. The loop stops whenever nothing is lit and CHRONOS is idle.
 * With reduced motion it shows the dim letters only.
 */
export function GlyphField({ thinking }: { thinking: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const thinkingRef = useRef(thinking);
  const kick = useRef<() => void>(() => {});
  useEffect(() => {
    thinkingRef.current = thinking;
    kick.current();
  }, [thinking]);

  useEffect(() => {
    const canvas = ref.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const base = document.createElement("canvas");
    const bctx = base.getContext("2d")!;

    let cols = 0, rows = 0, dpr = 1, w = 0, h = 0;
    let chars: string[] = [];
    let heat = new Float32Array(0);
    let dim = "rgba(0,0,0,.07)", lit = "#0b6652";
    let px = -1e4, py = -1e4, pointerIn = false;
    let raf = 0, lastFlicker = 0;

    const readColours = () => {
      const cs = getComputedStyle(host);
      const hex = (cs.getPropertyValue("--foreground").trim() || "#241c18").replace("#", "");
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) || 0);
      dim = `rgba(${r},${g},${b},0.09)`;
      lit = cs.getPropertyValue("--accent-ink").trim() || "#0b6652";
    };
    const rand = () => CHARS[(Math.random() * CHARS.length) | 0]!;
    const font = () => `600 ${11 * dpr}px ui-monospace, SFMono-Regular, Menlo, monospace`;

    const drawBase = () => {
      bctx.clearRect(0, 0, base.width, base.height);
      bctx.font = font();
      bctx.textAlign = "center";
      bctx.textBaseline = "middle";
      bctx.fillStyle = dim;
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) bctx.fillText(chars[r * cols + c]!, (c + 0.5) * CELL * dpr, (r + 0.5) * CELL * dpr);
    };

    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = host.clientWidth;
      h = host.clientHeight;
      cols = Math.ceil(w / CELL);
      rows = Math.ceil(h / CELL);
      for (const c of [canvas, base]) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      chars = Array.from({ length: cols * rows }, rand);
      heat = new Float32Array(cols * rows);
      drawBase();
      frame(performance.now());
    };

    function frame(now: number) {
      raf = 0;
      if (!reduce && thinkingRef.current && now - lastFlicker > 140) {
        // While thinking, swap a handful of letters so the field looks alive.
        lastFlicker = now;
        for (let k = 0; k < Math.max(8, (cols * rows) / 120); k++) chars[(Math.random() * chars.length) | 0] = rand();
        drawBase();
      }
      let hot = false;
      if (!reduce && pointerIn) {
        const c0 = Math.max(0, Math.floor((px - RADIUS) / CELL)), c1 = Math.min(cols - 1, Math.floor((px + RADIUS) / CELL));
        const r0 = Math.max(0, Math.floor((py - RADIUS) / CELL)), r1 = Math.min(rows - 1, Math.floor((py + RADIUS) / CELL));
        for (let r = r0; r <= r1; r++)
          for (let c = c0; c <= c1; c++) {
            const d = Math.hypot((c + 0.5) * CELL - px, (r + 0.5) * CELL - py);
            if (d < RADIUS) {
              const i = r * cols + c;
              heat[i] = Math.max(heat[i]!, 1 - d / RADIUS);
            }
          }
      }
      ctx!.clearRect(0, 0, canvas!.width, canvas!.height);
      ctx!.drawImage(base, 0, 0);
      ctx!.font = font();
      ctx!.textAlign = "center";
      ctx!.textBaseline = "middle";
      ctx!.fillStyle = lit;
      for (let i = 0; i < heat.length; i++) {
        const v = heat[i]!;
        if (v < 0.02) continue;
        hot = true;
        ctx!.globalAlpha = Math.min(0.6, v * 0.7);
        const r = (i / cols) | 0, c = i - r * cols;
        ctx!.fillText(chars[i]!, (c + 0.5) * CELL * dpr, (r + 0.5) * CELL * dpr);
        heat[i] = v * 0.93; // fade-out trail
      }
      ctx!.globalAlpha = 1;
      if (!reduce && (hot || thinkingRef.current)) raf = requestAnimationFrame(frame);
    }
    kick.current = () => {
      if (!raf && !reduce) raf = requestAnimationFrame(frame);
    };

    const move = (e: PointerEvent) => {
      const b = host.getBoundingClientRect();
      px = e.clientX - b.left;
      py = e.clientY - b.top;
      pointerIn = true;
      kick.current();
    };
    const leave = () => {
      pointerIn = false;
    };
    host.addEventListener("pointermove", move, { passive: true });
    host.addEventListener("pointerdown", move, { passive: true });
    host.addEventListener("pointerleave", leave);
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    const mo = new MutationObserver(() => {
      readColours();
      drawBase();
      frame(performance.now());
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
    readColours();
    resize();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      mo.disconnect();
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerdown", move);
      host.removeEventListener("pointerleave", leave);
    };
  }, []);

  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 -z-10 rounded-[inherit]" />;
}
