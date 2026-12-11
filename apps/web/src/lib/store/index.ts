import "server-only";
import { isDemoMode } from "../supabase/config";
import { memoryStore } from "./memory";
import { supabaseStore } from "./supabase";
import type { Store } from "./types";

export function getStore(): Store {
  return isDemoMode() ? memoryStore : supabaseStore;
}

export type * from "./types";
