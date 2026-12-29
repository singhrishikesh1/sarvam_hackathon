import type { DataRepo } from "./repo";
import { SupabaseRepo } from "./supabase";

let repo: DataRepo | null = null;

/** Production repository. Tests instantiate MemoryRepo directly. */
export function getRepo(): DataRepo {
  if (!repo) repo = new SupabaseRepo();
  return repo;
}

export type { DataRepo } from "./repo";
export * from "./types";
