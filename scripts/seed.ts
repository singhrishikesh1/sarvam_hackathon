/**
 * Seed a demo Aangan family in Supabase.
 *
 *   npm run seed
 *
 * Requires .env.local (or environment variables) with the Supabase URL and
 * service-role key. Safe to run again: it replaces this owner's elders.
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ quiet: true });

import { createClient } from "@supabase/supabase-js";

import { getAppUrl, getElderLinkTtlDays, getStorageBucket } from "@/lib/server/env";
import { generateElderToken, hashElderToken } from "@/lib/server/security";
import { defaultStepStatus } from "@/lib/db/types";

const DAY = 86_400_000;
const now = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const dateOnly = (ms: number) => new Date(ms).toISOString().slice(0, 10);

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) {
    throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY before seeding.");
  }
  const email = (process.env.SEED_EMAIL || "demo@aangan.local").trim().toLowerCase();
  const name = process.env.SEED_NAME?.trim() || "Rishikesh Singh";
  const language = process.env.SEED_LANGUAGE?.trim() || "en-IN";
  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Auth user (create or reuse)
  let user = null;
  const created = await supabase.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { name, language },
  });
  if (created.data.user) {
    user = created.data.user;
  } else {
    const { data: listed, error: listError } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (listError) throw listError;
    user = listed.users.find((candidate) => candidate.email?.toLowerCase() === email) ?? null;
    if (!user) throw new Error(`Could not create or find the seed user: ${created.error?.message ?? "unknown"}`);
  }
  console.log(`Auth user: ${email} (${user.id})`);

  // 2. Profile
  const { error: profileError } = await supabase.from("profiles").upsert(
    { id: user.id, name, language },
    { onConflict: "id" },
  );
  if (profileError) throw profileError;

  // 3. Replace this owner's elders (cascades links, messages, reminders, documents, voice)
  const { error: deleteError } = await supabase.from("elders").delete().eq("owner_id", user.id);
  if (deleteError) throw deleteError;

  const { data: elders, error: elderError } = await supabase
    .from("elders")
    .insert([
      {
        owner_id: user.id,
        name: "Sunita Sharma",
        relation: "Maa",
        language: "hi-IN",
        last_contact_at: iso(now - 1 * DAY),
      },
      {
        owner_id: user.id,
        name: "Rajesh Singh",
        relation: "Papa",
        language: "hi-IN",
        last_contact_at: iso(now - 6 * DAY),
      },
    ])
    .select("*");
  if (elderError || !elders) throw elderError ?? new Error("Elders were not created.");
  const maa = elders.find((elder) => elder.relation === "Maa")!;
  const papa = elders.find((elder) => elder.relation === "Papa")!;

  // 4. Private elder links. Only hashes are stored; plaintext is printed once.
  const expiresAt = iso(now + getElderLinkTtlDays() * DAY);
  const tokens: Record<string, string> = {};
  for (const elder of [maa, papa]) {
    const token = generateElderToken();
    tokens[elder.id] = token;
    const { error } = await supabase.from("elder_links").insert({
      elder_id: elder.id,
      token_hash: hashElderToken(token),
      expires_at: expiresAt,
    });
    if (error) throw error;
  }

  // 5. Messages
  const done = Object.fromEntries(Object.keys(defaultStepStatus()).map((step) => [step, "done"]));
  const { error: messageError } = await supabase.from("messages").insert([
    {
      elder_id: maa.id,
      sender: "member",
      audio_path: null,
      transcript: "Maa, did you take your medicine today? I'll call you tonight.",
      translated_text: "माँ, क्या आपने आज दवा ली? मैं आज रात फ़ोन करूँगा।",
      summary: "You asked Maa about her medicine and promised to call tonight.",
      status: "ready",
      step_status: done,
      prism_score: 0.72,
      duration_seconds: 18,
      created_at: iso(now - 1 * DAY - 2 * 3_600_000),
    },
    {
      elder_id: maa.id,
      sender: "elder",
      audio_path: null,
      transcript: "हाँ बेटा, दवा ले ली। मंगलवार को डॉक्टर के पास जाना है, तुम चिंता मत करो।",
      translated_text: "Maa took her medicine. She has a doctor's appointment on Tuesday and told you not to worry.",
      summary: "Maa took her medicine. Doctor visit on Tuesday.",
      status: "ready",
      step_status: done,
      prism_score: 0.68,
      duration_seconds: 14,
      created_at: iso(now - 1 * DAY - 3_600_000),
    },
    {
      elder_id: papa.id,
      sender: "member",
      audio_path: null,
      transcript: "Papa, did the plumber come? I'll send the money today.",
      translated_text: "पापा, क्या प्लंबर आया? मैं आज पैसे भेज दूँगा।",
      summary: "You asked Papa about the plumber and promised to send money today.",
      status: "ready",
      step_status: done,
      prism_score: 0.58,
      duration_seconds: 12,
      created_at: iso(now - 6 * DAY),
    },
  ]);
  if (messageError) throw messageError;

  // 6. Reminders
  const { error: reminderError } = await supabase.from("reminders").insert([
    { elder_id: maa.id, text: "Ask how the doctor visit went", due_date: dateOnly(now + 3 * DAY), done: false },
    { elder_id: maa.id, text: "Check if the new medicine suits her", due_date: null, done: false },
    { elder_id: papa.id, text: "Ask if the plumber came", due_date: null, done: false },
  ]);
  if (reminderError) throw reminderError;

  // 7. One paper result
  const { error: documentError } = await supabase.from("documents").insert({
    elder_id: maa.id,
    file_path: "seed/clinic-letter.pdf",
    extracted_text:
      "Dr. Rao's Clinic: Please come for a blood pressure check on Tuesday at 10 am. Bring your medicine list.",
    translated_text:
      "डॉ. राव का क्लिनिक: कृपया मंगलवार सुबह 10 बजे रक्तचाप जाँच के लिए आएँ। अपनी दवाओं की सूची साथ लाएँ।",
    audio_path: null,
    title: "Clinic letter",
    audio_duration: 22,
    created_at: iso(now - 2 * DAY),
  });
  if (documentError) throw documentError;

  // 8. Magic sign-in link (printed once; also emailed by Supabase if SMTP is set up)
  const appUrl = getAppUrl();
  const link = await supabase.auth.admin.generateLink({
    type: "magiclink",
    email,
    options: { redirectTo: `${appUrl}/auth/callback` },
  });
  if (link.error) {
    console.warn(`Could not generate a sign-in link: ${link.error.message}`);
  }

  console.log("\nSeeded Aangan:");
  console.log(`  App: ${appUrl}`);
  console.log(`  Maa link:  ${appUrl}/e/${tokens[maa.id]}`);
  console.log(`  Papa link: ${appUrl}/e/${tokens[papa.id]}`);
  console.log(`  Storage bucket: ${getStorageBucket()} (private)`);
  if (link.data.properties?.action_link) {
    console.log(`  Sign-in link (open once): ${link.data.properties.action_link}`);
  }
  console.log("\nThese links are shown only now; only their hashes are stored.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
