import { redirect } from "next/navigation";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Entry point: the sign-in page comes first.
 * A signed-in member goes straight to /home; everyone else lands on /login.
 * (middleware.ts runs the same check before this page renders.)
 */
export default async function RootPage() {
  let signedIn = false;
  try {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.auth.getUser();
    signedIn = Boolean(data.user);
  } catch {
    signedIn = false;
  }
  redirect(signedIn ? "/home" : "/login");
}
