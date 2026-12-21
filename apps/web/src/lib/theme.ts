/** The looks an owner can pick. Stored in the "theme" cookie so the server renders the right one (no flash). */
export const THEMES = ["brown-dark", "brown-light", "black", "silver", "desert", "mono"] as const;
export type Theme = (typeof THEMES)[number];
export const DEFAULT_THEME: Theme = "brown-light";
export const THEME_COOKIE = "theme";

/** Reads a cookie value, including the old "light"/"dark" values from before there were four themes.
 * A theme that was removed (such as "mint", dropped 2026-12-21) falls back to the default. */
export function parseTheme(v: string | undefined): Theme {
  if (v === "dark") return "brown-dark";
  if (v === "light") return "brown-light";
  return (THEMES as readonly string[]).includes(v ?? "") ? (v as Theme) : DEFAULT_THEME;
}

/** Dark themes also get the `dark` class, which Tailwind's `dark:` variants use. */
export const isDarkTheme = (t: Theme) => t === "brown-dark" || t === "black";

/** Attributes for <html>. Brown themes use the base palette; the others add data-theme overrides (theme.css). */
export function themeAttrs(t: Theme): { className: string; dataTheme: string | undefined } {
  return { className: isDarkTheme(t) ? "dark" : "", dataTheme: t === "brown-dark" || t === "brown-light" ? undefined : t };
}

/** Colours of the little swatch shown for each theme in the picker. */
export const SWATCH: Record<Theme, [string, string]> = {
  "brown-dark": ["#2f241f", "#f3ddca"],
  "brown-light": ["#e9d8c6", "#2a201c"],
  black: ["#0d1112", "#12707a"],
  silver: ["#c9cdd2", "#f2c200"],
  desert: ["#e8c08c", "#14213d"],
  mono: ["#ebeae6", "#141414"],
};
