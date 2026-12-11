import "server-only";
import { anthropicModel } from "./anthropic";
import { demoModel } from "./demo";
import type { ChatModel } from "./types";

/**
 * Which model answers. With no ANTHROPIC_API_KEY (or CHRONOS_PROVIDER=demo) the scripted demo answers:
 * no cost, no key needed. Another provider = another adapter implementing ChatModel.
 */
export function chronosModel(): ChatModel {
  const provider = process.env.CHRONOS_PROVIDER ?? (process.env.ANTHROPIC_API_KEY ? "anthropic" : "demo");
  return provider === "anthropic" ? anthropicModel() : demoModel();
}
