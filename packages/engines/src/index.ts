// Shared, industry-agnostic core
export * from "./core/provenance";
export * from "./core/engine";
export * from "./core/stats";
export { EngineRegistry } from "./core/registry";
export { digest, stableStringify } from "./core/digest";

// Engines (one so far)
import { EngineRegistry } from "./core/registry";
import { cafeHourlyEngine } from "./engines/cafe-hourly";
export * as cafeHourly from "./engines/cafe-hourly";

export function createDefaultRegistry(): EngineRegistry {
  return new EngineRegistry().register(cafeHourlyEngine);
}

// Daily sales tracking (not a simulation: arithmetic on what the business recorded)
export * as sales from "./sales";
