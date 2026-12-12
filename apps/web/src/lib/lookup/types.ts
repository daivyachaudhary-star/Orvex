import { z } from "zod";
import type { WeekHours } from "./opening-hours";

/** Where a found fact came from. Shown next to it; never called "verified". */
export const FOUND_SOURCES = ["register", "osm", "google"] as const;
export type FoundSource = (typeof FOUND_SOURCES)[number];

/** One company from the Estonian business register (äriregister). */
export interface RegisterMatch {
  regCode: string;
  legalName: string;
  /** Register status letter: R registered, L in liquidation, N bankrupt. */
  status: string;
  legalAddress: string | null;
  /** The legal address mentions the town the owner typed. */
  inTown: boolean;
}

/** One place from a map (OpenStreetMap or Google). */
export interface PlaceMatch {
  provider: "osm" | "google";
  /** OSM: "node/123", "way/456". Google: the place id. */
  ref: string;
  name: string;
  address: string | null;
  city: string | null;
  lat: number | null;
  lon: number | null;
  /** The map's own text, shown to the owner as found. */
  openingHoursRaw: string | null;
  /** Parsed into the sign-up's three day types, if it could be read. */
  hours: WeekHours | null;
  hoursApproximate: boolean;
  /** e.g. "cafe", "restaurant". */
  kind: string | null;
  inTown: boolean;
}

export type SourceStatus = "ok" | "empty" | "unavailable" | "off";

export interface LookupResult {
  register: { status: SourceStatus; matches: RegisterMatch[] };
  places: { status: SourceStatus; matches: PlaceMatch[]; providers: Array<"osm" | "google"> };
}

export type LookupResponse = { ok: true; result: LookupResult } | { ok: false; error: "invalid" | "signed_out" | "rate_limited" | "disabled" };

// ---------------------------------------------------------------- what the owner confirmed (sent with the answers)

const Text = (max: number) => z.string().trim().min(1).max(max);
const Hour = z.number().int().min(0).max(23);
const EndHour = z.number().int().min(1).max(24);
const Day = z.union([z.literal("closed"), z.object({ open: Hour, close: EndHour })]);

export const ConfirmedRegisterSchema = z.object({
  regCode: z.string().regex(/^\d{8}$/),
  legalName: Text(200),
  legalAddress: z.string().trim().max(300).nullable(),
});

export const ConfirmedPlaceSchema = z.object({
  provider: z.enum(["osm", "google"]),
  ref: z.string().trim().min(1).max(300).regex(/^[A-Za-z0-9_\-/:.]+$/),
  name: Text(200),
  address: z.string().trim().max(300).nullable(),
  city: z.string().trim().max(120).nullable(),
  lat: z.number().min(-90).max(90).nullable(),
  lon: z.number().min(-180).max(180).nullable(),
});

/** Everything the owner picked on "Is this you?". Absent = skipped. */
export const FoundSchema = z.object({
  /** Date of the lookup (YYYY-MM-DD). */
  on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  register: ConfirmedRegisterSchema.nullable(),
  /** First = the main location. */
  places: z.array(ConfirmedPlaceSchema).max(20),
  /** Set when the opening hours were prefilled from a place and the owner kept them unchanged. */
  hoursFrom: z
    .object({ provider: z.enum(["osm", "google"]), ref: z.string().max(300), raw: z.string().max(300).nullable(), hours: z.object({ weekday: Day, saturday: Day, sunday: Day }) })
    .nullable(),
});
export type Found = z.infer<typeof FoundSchema>;
