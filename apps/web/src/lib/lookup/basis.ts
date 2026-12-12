/** Basis text stored with a fact that the owner confirmed from a lookup. English, like every stored basis. */
const NAMES = { osm: "OpenStreetMap", google: "Google Maps" } as const;

export const foundHoursBasis = (provider: "osm" | "google", ref: string, on: string, raw: string | null) =>
  `Opening hours found on ${NAMES[provider]} (${ref}) on ${on}${raw ? `: "${raw.replace(/"/g, "'").slice(0, 200)}"` : ""}. Checked by the owner at sign-up.`;

export const FOUND_HOURS_BASIS_RE = /^Opening hours found on (OpenStreetMap|Google Maps) \((.+?)\) on (\d{4}-\d{2}-\d{2})(?:: "(.*)")?\. Checked by the owner at sign-up\.$/;

/** Which lookup source a stored basis names, if any. */
export function foundSourceOf(basis: string | null | undefined): { provider: "osm" | "google"; on: string } | null {
  const m = basis ? FOUND_HOURS_BASIS_RE.exec(basis) : null;
  return m ? { provider: m[1] === "OpenStreetMap" ? "osm" : "google", on: m[3]! } : null;
}
