"use client";
import { useEffect, useState, type ReactNode } from "react";
import { BorderBeam } from "border-beam";

/** Follows the app's own light/dark switch (the `dark` class on <html>), not the system setting. */
function useDarkClass() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const el = document.documentElement;
    const read = () => setDark(el.classList.contains("dark"));
    read();
    const obs = new MutationObserver(read);
    obs.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);
  return dark;
}

/**
 * A slow, warm light travelling around an input, to say "type here".
 * Uses the MIT-licensed `border-beam` package, tuned to our palette. The package itself stops the
 * motion when the person prefers reduced motion; `active={false}` stops it while busy.
 */
export function InputBeam({ children, active = true, className }: { children: ReactNode; active?: boolean; className?: string }) {
  const dark = useDarkClass();
  return (
    <BorderBeam
      size="md"
      colorVariant="sunset"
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
