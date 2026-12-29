import { NextResponse } from "next/server";

import { requireProfile } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { enforceRateLimits, ipBucket, userBucket } from "@/lib/rate-limit";
import { errorResponse, AppError } from "@/lib/server/api";
import { logWarn } from "@/lib/server/log";
import { getStorage } from "@/lib/storage";
import { orphanUploads, ownerUploadPrefixes } from "@/lib/upload-rules";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function DELETE(request: Request) {
  try {
    const { user, profile } = await requireProfile();
    const repo = getRepo();
    await enforceRateLimits([
      { repo, bucket: userBucket(profile.id, "account_delete"), limit: 3, windowSeconds: 3600 },
      { repo, bucket: ipBucket(request, "account_delete"), limit: 6, windowSeconds: 3600 },
    ]);

    const storage = getStorage();
    const paths = await repo.listStoragePathsForOwner(profile.id);

    // Files uploaded but never attached (an abandoned recording, a failed send)
    // are not in the database. Sweep the owner's folders and delete those too.
    const elders = await repo.listElders(profile.id);
    const orphans: string[] = [];
    for (const prefix of ownerUploadPrefixes(profile.id, elders.map((elder) => elder.id))) {
      try {
        orphans.push(...orphanUploads(await storage.list(prefix), paths));
      } catch (sweepError) {
        logWarn("account", "orphan upload sweep failed", {
          code: sweepError instanceof Error ? sweepError.name : typeof sweepError,
        });
      }
    }

    const allPaths = [...new Set([...paths, ...orphans])];
    if (allPaths.length > 0) {
      await storage.remove(allPaths);
    }

    const { error } = await getAdminSupabase().auth.admin.deleteUser(user.id);
    if (error) {
      logWarn("account", "auth user delete failed", { code: error.code, status: error.status });
      throw new AppError("Your account couldn't be deleted right now. Please try again.", {
        status: 500,
        code: "account_delete_failed",
      });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
