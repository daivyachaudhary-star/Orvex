"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { ArrowUpRight } from "lucide-react";

/** Keyboard rows as relative key widths. Drawn in CSS: a generic layout, no brand, no logo, no legends. */
const ROWS: number[][] = [
  Array(14).fill(1),
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.6],
  [1.5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.1],
  [1.8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.8],
  [2.3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.3],
  [1, 1, 1, 1.25, 5.2, 1.25, 1, 1, 1, 1],
];

/**
 * Landing hero: a laptop seen from above, its lid leaning back. The lid shows a real Orvex screen (a simulated
 * result, in the visitor's theme). As the visitor scrolls, that screen lifts off the lid, straightens and grows
 * into a large flat screenshot in the middle of the view, while the lid behind it is left dark with a prompt.
 * Only transform and opacity change, driven by CSS variables set once per frame. Reduced motion: no movement.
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
  const slot = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sec = section.current, sl = slot.current;
    if (!sec || !sl) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    sec.dataset.motion = "on";
    let raf = 0;

    // Where the lid's screen sits when the stage is pinned, and how far the shot must move and grow.
    const measure = () => {
      sec.style.setProperty("--e", "0");
      const stage = sl.closest(".laptop-stage")!.getBoundingClientRect();
      const r = sl.getBoundingClientRect(); // untransformed slot (the tilt lives on a child)
      const vw = window.innerWidth, vh = window.innerHeight;
      const cx = r.left + r.width / 2;
      const cy = r.top - stage.top + r.height / 2;
      const s = Math.min((vw * (vw >= 640 ? 0.84 : 0.94)) / r.width, (vh * 0.8) / r.height);
      sec.style.setProperty("--dx", `${vw / 2 - cx}px`);
      sec.style.setProperty("--dy", `${vh / 2 - cy}px`);
      sec.style.setProperty("--s", String(Math.max(1, s)));
      update();
    };

    const update = () => {
      raf = 0;
      const b = sec.getBoundingClientRect();
      const range = b.height - window.innerHeight;
      const p = range > 0 ? Math.min(1, Math.max(0, -b.top / range)) : 0;
      // Lift off during the first 70% of the scroll, then hold the big screen for a moment.
      const k = Math.min(1, p / 0.7);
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
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.1em] text-accent-ink">{eyebrow}</p>
          <h1 className="mx-auto max-w-3xl text-[30px] font-extrabold leading-[1.08] tracking-[-0.03em] sm:text-[44px]">{title}</h1>
          <p className="mx-auto mt-3 max-w-xl text-[15px] leading-relaxed text-muted-foreground">{subtitle}</p>
          <Link href={href} className="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-primary px-6 text-[15px] font-bold text-primary-ink shadow-[0_6px_20px_rgb(0_0_0/.18)] hover:bg-primary-hover">
            {cta} <ArrowUpRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>

        <div className="laptop" aria-hidden>
          <div className="laptop-lid">
            <div className="laptop-lid-face">
              <div className="laptop-lid-screen">
                <span className="laptop-prompt">&gt;</span>
              </div>
            </div>
            {/* The real screen: starts on the lid, then lifts off. */}
            <div ref={slot} className="laptop-shot-slot">
              <div className="laptop-shot-move">
                <div className="laptop-shot-tilt">
                  <div className="laptop-shot" />
                </div>
              </div>
            </div>
          </div>
          <div className="laptop-base">
            <div className="laptop-keyboard">
              {ROWS.map((row, i) => (
                <div key={i} className="laptop-row">
                  {row.map((w, j) => (
                    <span key={j} className="laptop-key" style={{ flexGrow: w }} />
                  ))}
                </div>
              ))}
            </div>
            <div className="laptop-pad" />
          </div>
        </div>
        <p className="laptop-caption text-center text-[12.5px] text-muted-foreground">{caption}</p>
      </div>
    </section>
  );
}
