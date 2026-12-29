import type { User } from "@supabase/supabase-js";

import { getRepo } from "@/lib/db";
import type { ProfileRow } from "@/lib/db/types";
import { AppError } from "@/lib/server/api";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function getOptionalUser(): Promise<User | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ?? null;
}

export async function requireUser(): Promise<User> {
  const user = await getOptionalUser();
  if (!user) {
    throw new AppError("Please sign in first.", { status: 401, code: "unauthorized" });
  }
  return user;
}

function nameFromUser(user: User): string {
  const metadataName = user.user_metadata?.name;
  if (typeof metadataName === "string" && metadataName.trim()) return metadataName.trim();
  const emailName = (user.email ?? "").split("@")[0]?.replace(/[._-]+/g, " ") ?? "";
  return emailName || "Aangan member";
}

export async function requireProfile(): Promise<{ user: User; profile: ProfileRow }> {
  const user = await requireUser();
  const repo = getRepo();
  const existing = await repo.getProfile(user.id);
  const profile =
    existing ??
    (await repo.getOrCreateProfile({
      id: user.id,
      name: nameFromUser(user),
      language: "en-IN",
    }));
  return { user, profile };
}

export function userEmail(user: User): string {
  return user.email ?? "";
}
