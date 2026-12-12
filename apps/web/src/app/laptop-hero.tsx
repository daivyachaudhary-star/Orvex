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
 * Landing hero. The site opens on a laptop seen from above; its screen shows the real Orvex home screen (live
 * HTML, not a picture). Scrolling zooms into that screen until it fills the whole browser window, edge to edge,
 * and from there it simply is the page. The home screen is laid out at full window size from the start and
 * only shrunk and cropped onto the laptop, so nothing is cut off when it arrives. Only transform, clip-path and
 * opacity change, once per frame. With reduced motion there is no laptop: the home screen sits in the page.
 */
export function LaptopHero({
  intro,
  eyebrow,
  title,
  subtitle,
  cta,
  href,
  caption,
}: {
  intro: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  cta: string;
  href: string;
  caption: string;
}) {
  const section = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const slotRef = useRef<HTMLDivElement>(null);
  const moveRef = useRef<HTMLDivElement>(null);
  const homeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sec = section.current,
      stage = stageRef.current,
      slot = slotRef.current,
      move = moveRef.current,
      home = homeRef.current;
    if (!sec || !stage || !slot || !move || !home) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    // The screen's place in the pinned stage, and how much of the bottom of the window-sized home screen is
    // cropped so that its top part has the screen's shape. The top (title, button) is what shows on the laptop.
    let g = { x: 0, y: 0, k: 1, cb: 0, H: 1 };

    const measure = () => {
      sec.style.setProperty(
        "--vw",
        `${document.documentElement.clientWidth}px`,
      );
      const st = stage.getBoundingClientRect();
      const r = slot.getBoundingClientRect(); // untransformed copy of the lid's screen
      const W = st.width,
        H = st.height;
      const k = r.width / W;
      g = {
        x: r.left - st.left,
        y: r.top - st.top,
        k,
        cb: Math.max(0, H - r.height / k),
        H,
      };
      sec.dataset.ready = "1";
      update();
    };

    const update = () => {
      raf = 0;
      const b = sec.getBoundingClientRect();
      const range = b.height - window.innerHeight;
      const p = range > 0 ? Math.min(1, Math.max(0, -b.top / range)) : 0;
      // Zoom in during the first 72% of the scroll, then hold the full-window home screen for a moment.
      const t = Math.min(1, p / 0.72);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const u = 1 - e;
      const k = g.k + (1 - g.k) * e;
      const cb = g.cb * u;
      // The home screen's top-left sits on the screen's top-left at the start and on 0,0 at the end.
      move.style.transform = `translate3d(${g.x * u}px, ${g.y * u}px, 0) scale(${k})`;
      home.style.clipPath =
        u < 0.001 ? "none" : `inset(0 0 ${cb}px round ${(8 * u) / k}px)`;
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
      <div ref={stageRef} className="laptop-stage">
        <p className="laptop-intro text-center text-[13px] font-bold uppercase tracking-[0.12em] text-accent-ink">
          {intro}
        </p>

        <div className="laptop" aria-hidden>
          <div className="laptop-lid">
            <div className="laptop-lid-face">
              <div className="laptop-lid-screen" />
            </div>
            <div className="laptop-slot">
              <div ref={slotRef} className="laptop-slot-screen" />
            </div>
          </div>
          <div className="laptop-base">
            <div className="laptop-keyboard">
              {ROWS.map((row, i) => (
                <div key={i} className="laptop-row">
                  {row.map((w, j) => (
                    <span
                      key={j}
                      className="laptop-key"
                      style={{ flexGrow: w }}
                    />
                  ))}
                </div>
              ))}
            </div>
            <div className="laptop-pad" />
          </div>
        </div>

        {/* The real home screen. Window-sized; shrunk onto the laptop, then grows back to fill the window. */}
        <div ref={moveRef} className="laptop-home-move">
            <div ref={homeRef} className="laptop-home">
              <div className="laptop-home-inner">
                <p className="mb-3 text-xs font-bold uppercase tracking-[0.1em] text-accent-ink">
                  {eyebrow}
                </p>
                <h1 className="mx-auto max-w-[16em] text-[clamp(30px,4.2vw,64px)] font-extrabold leading-[1.06] tracking-[-0.03em]">
                  {title}
                </h1>
                <p className="mx-auto mt-4 max-w-[34em] text-[clamp(15px,1.25vw,19px)] leading-relaxed text-muted-foreground">
                  {subtitle}
                </p>
                <Link
                  href={href}
                  className="mt-6 inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-[15px] font-bold text-primary-ink shadow-[0_6px_20px_rgb(0_0_0/.18)] hover:bg-primary-hover"
                >
                  {cta} <ArrowUpRight className="h-4 w-4" aria-hidden />
                </Link>
                <figure className="laptop-home-shot">
                  <div
                    className="laptop-home-img"
                    role="img"
                    aria-label={caption}
                  />
                  <figcaption className="mt-2 text-[12.5px] text-muted-foreground">
                    {caption}
                  </figcaption>
                </figure>
              </div>
          </div>
        </div>
      </div>
    </section>
  );
}
