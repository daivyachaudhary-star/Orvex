"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { ArrowUpRight } from "lucide-react";

/**
 * Landing hero: a plain, logo-free laptop drawn in CSS whose screen shows a real Orvex screen (a simulated
 * result, in the visitor's theme). Scrolling down pins the stage and grows the laptop until its screen
 * fills the viewport. Only transform and opacity change, driven by a few CSS variables set once per frame.
 * With reduced motion the laptop simply sits in the page.
 */
export function LaptopHero({
  eyebrow,
  title,
  subtitle,
  cta,
  href,
  caption,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  cta: string;
  href: string;
  caption: string;
}) {
  const section = useRef<HTMLElement>(null);
  const laptop = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sec = section.current, lap = laptop.current, scr = screen.current;
    if (!sec || !lap || !scr) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    sec.dataset.motion = "on";

    let raf = 0;
    let geo = { dx: 0, dy: 0, s: 1, ox: 0, oy: 0 };

    // Where the screen sits when the stage is pinned, and how far it must grow to cover the viewport.
    const measure = () => {
      sec.style.setProperty("--e", "0");
      const stage = lap.parentElement!.getBoundingClientRect();
      const l = lap.getBoundingClientRect();
      const r = scr.getBoundingClientRect();
      const vw = window.innerWidth, vh = window.innerHeight;
      const cx = r.left + r.width / 2;
      const cy = r.top - stage.top + r.height / 2;
      geo = {
        dx: vw / 2 - cx,
        dy: vh / 2 - cy,
        // Landscape: cover the whole viewport. Portrait (phones): fill the width, so the screen stays readable
        // instead of zooming into its middle.
        s: vw >= vh ? Math.max(vw / r.width, vh / r.height) * 1.02 : vw / r.width,
        ox: r.left - l.left + r.width / 2,
        oy: r.top - l.top + r.height / 2,
      };
      sec.style.setProperty("--dx", `${geo.dx}px`);
      sec.style.setProperty("--dy", `${geo.dy}px`);
      sec.style.setProperty("--s", String(geo.s));
      lap.style.transformOrigin = `${geo.ox}px ${geo.oy}px`;
      update();
    };

    const update = () => {
      raf = 0;
      const b = sec.getBoundingClientRect();
      const range = b.height - window.innerHeight;
      const p = range > 0 ? Math.min(1, Math.max(0, -b.top / range)) : 0;
      // Grow during the first 75% of the scroll, then hold the full screen for a moment.
      const k = Math.min(1, p / 0.75);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      sec.style.setProperty("--e", e.toFixed(4));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };

    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(document.documentElement);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      ro.disconnect();
    };
  }, []);

  return (
    <section ref={section} className="laptop-scroll relative z-10">
      <div className="laptop-stage">
        <div className="laptop-copy text-center">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.1em] text-accent-ink">{eyebrow}</p>
          <h1 className="mx-auto max-w-3xl text-[32px] font-extrabold leading-[1.08] tracking-[-0.03em] sm:text-[48px]">{title}</h1>
          <p className="mx-auto mt-3 max-w-xl text-[15px] leading-relaxed text-muted-foreground sm:text-[16px]">{subtitle}</p>
          <Link href={href} className="mt-6 inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-[15px] font-bold text-primary-ink shadow-[0_6px_20px_rgb(0_0_0/.18)] hover:bg-primary-hover">
            {cta} <ArrowUpRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>

        <div ref={laptop} className="laptop" aria-hidden>
          <div className="laptop-lid">
            <span className="laptop-cam" />
            <div ref={screen} className="laptop-screen" />
          </div>
          <div className="laptop-base">
            <div className="laptop-keys" />
            <div className="laptop-pad" />
          </div>
        </div>
        <p className="laptop-caption mt-3 text-center text-[12.5px] text-muted-foreground">{caption}</p>
      </div>
    </section>
  );
}
