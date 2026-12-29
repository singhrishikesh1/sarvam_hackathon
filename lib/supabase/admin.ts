import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { requireSupabaseAdminConfig } from "@/lib/server/env";

let adminClient: SupabaseClient | null = null;
let adminKey = "";

/** Service-role client. Never import this module from a Client Component. */
export function getAdminSupabase(): SupabaseClient {
  const { url, serviceKey } = requireSupabaseAdminConfig();
  if (!adminClient || adminKey !== serviceKey) {
    adminClient = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    adminKey = serviceKey;
  }
  return adminClient;
}
