import "server-only";
import { anthropicModel } from "./anthropic";
import { builtinModel } from "./builtin";
import { geminiModel } from "./gemini";
import { groqModel } from "./groq";
import type { ChatModel } from "./types";

export type Provider = "builtin" | "anthropic" | "groq" | "gemini";

/**
 * Which model answers CHRONOS. The only switch: tools, number guard and screens are the same for all.
 *
 * - No settings: the built-in model (free, no AI, no data leaves the app).
 * - ANTHROPIC_API_KEY set: Claude.
 * - CHRONOS_PROVIDER=groq plus GROQ_API_KEY: Groq, for testing. Never chosen just because a key exists.
 * - CHRONOS_PROVIDER=gemini plus GEMINI_API_KEY: Google Gemini. Also never chosen just because a key exists.
 * - CHRONOS_PROVIDER=builtin (or the old "demo"): built-in even with a key.
 * A provider whose key is missing falls back to built-in rather than failing every question.
 */
export function chronosProvider(env: Record<string, string | undefined> = process.env): Provider {
  const wanted = (env.CHRONOS_PROVIDER ?? "").trim().toLowerCase();
  if (wanted === "builtin" || wanted === "demo") return "builtin";
  if (wanted === "groq") return env.GROQ_API_KEY ? "groq" : "builtin";
  if (wanted === "gemini") return env.GEMINI_API_KEY ? "gemini" : "builtin";
  if (wanted === "anthropic") return env.ANTHROPIC_API_KEY ? "anthropic" : "builtin";
  return env.ANTHROPIC_API_KEY ? "anthropic" : "builtin";
}

export function chronosModel(): ChatModel {
  const p = chronosProvider();
  return p === "anthropic" ? anthropicModel() : p === "groq" ? groqModel() : p === "gemini" ? geminiModel() : builtinModel();
}
