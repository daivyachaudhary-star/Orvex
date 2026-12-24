/** When the app asks a user for a review: every 4 days, until they leave one or say "don't ask again". */
export const ASK_EVERY_DAYS = 4;
const DAY = 86_400_000;

/** What this browser remembers (localStorage). `next`: earliest time to ask again, in ms; `never`: don't. */
export type AskMemory = { next: number } | "never" | null;

export function readAsk(raw: string | null): AskMemory {
  if (raw === "never") return "never";
  const next = Number(raw);
  return raw && Number.isFinite(next) ? { next } : null;
}

export const dueInBrowser = (m: AskMemory, now: number) => m !== "never" && (m === null || now >= m.next);

export const nextAsk = (now: number, days = ASK_EVERY_DAYS) => String(now + days * DAY);

/** A brand-new user has nothing to review yet, so the first ask also waits 4 days from sign-up. */
export const oldEnough = (createdAt: string, now: number) => now - Date.parse(createdAt) >= ASK_EVERY_DAYS * DAY;

/** Pages where the card may appear: the owner's own screens, never sign-up, legal, demo or the dashboard. */
const PAGES = ["/today", "/profile", "/menu", "/sales", "/simulate", "/decisions", "/risks", "/activity"];
export const mayAskOn = (path: string) => PAGES.some((p) => path === p || path.startsWith(`${p}/`));
