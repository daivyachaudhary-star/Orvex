"use client";
import { useEffect, useState, type ReactNode } from "react";
import { BorderBeam, type BorderBeamColorVariant } from "border-beam";

type Look = { dark: boolean; variant: BorderBeamColorVariant };

/** Follows the app's own theme picker (`dark` class and data-theme on <html>), not the system setting. */
function useLook(): Look {
  const [look, setLook] = useState<Look>({ dark: false, variant: "sunset" });
  useEffect(() => {
    const el = document.documentElement;
    const read = () => {
      const t = el.dataset.theme;
      // Warm glow for brown and desert, petrol-blue for black and mint, gold for silver.
      setLook({ dark: el.classList.contains("dark"), variant: t === "black" || t === "mint" ? "ice" : t === "silver" ? "gold" : "sunset" });
    };
    read();
    const obs = new MutationObserver(read);
    obs.observe(el, { attributes: true, attributeFilter: ["class", "data-theme"] });
    return () => obs.disconnect();
  }, []);
  return look;
}

/**
 * A slow, warm light travelling around an input, to say "type here".
 * Uses the MIT-licensed `border-beam` package, tuned to each theme. The package itself stops the
 * motion when the person prefers reduced motion; `active={false}` stops it while busy.
 */
export function InputBeam({ children, active = true, className }: { children: ReactNode; active?: boolean; className?: string }) {
  const { dark, variant } = useLook();
  return (
    <BorderBeam
      size="md"
      colorVariant={variant}
      theme={dark ? "dark" : "light"}
      duration={3.4}
      hueRange={18}
      strength={dark ? 0.85 : 1}
      brightness={dark ? 1.3 : 1.5}
      active={active}
      className={className}
    >
      {children}
    </BorderBeam>
  );
}
