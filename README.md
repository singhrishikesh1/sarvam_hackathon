# Aangan

**Call family more, even when you can't call.** A 30-second voice note becomes a call home: your parent hears it in their language and your voice, taps Listen and Reply, and you get their reply translated back with a summary and reminders.

**Track:** Call Family More — Sarvam Year-End Hackathon

**Live link:** Not deployed yet. This build has not been pushed to Vercel because no Vercel/Supabase/Sarvam credentials were available in the build environment.

**Demo video:** Not recorded yet. A 2-minute shot-by-shot script is in [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md).

## Screenshots

These two are captured from the current build at 360×800. Authenticated screens (`/home`, `/elder/[id]`, `/settings`, `/e/[token]`) need a deployed Supabase project; capture them after the checklist in [`docs/DEPLOY_CHECKLIST.md`](docs/DEPLOY_CHECKLIST.md).

| How it works (`/welcome`) | Sign in (`/login` — the entry page) |
| --- | --- |
| ![How Aangan works](docs/screenshots/01-landing.png) | ![Sign-in page](docs/screenshots/02-login.png) |

## The problem

Adult children and their parents live in different cities and often different languages. A phone call needs both people free at the same moment; a text message is hard for a parent who reads slowly or not in English. The result is fewer conversations than either person wants.

Aangan makes the smallest useful exchange easy: the child speaks for 30 seconds, the parent listens and replies with one large button, and the child gets the reply in their own language. A round lamp on the child's home screen shows how long it has been since the last exchange, with the truth in words: “You last spoke 6 days ago.”

## Entry flow

`/` is not a landing page — it resolves to the sign-in page. A signed-out visitor is redirected to `/login`
(by `middleware.ts`, with a server-side redirect in `app/page.tsx` as a fallback); a signed-in member goes
straight to `/home`. Protected pages (`/home`, `/elder/*`, `/settings/*`) bounce to `/login?next=…` and come
back after the magic-link sign-in. The "how it works" page lives at `/welcome` and is linked from the login page.

## How it works

```mermaid
flowchart TD
    A[Member records a note] --> B[POST /api/uploads/sign]
    B --> C[Browser uploads straight to private Supabase Storage]
    C --> D[POST /api/messages]
    D --> E[POST /api/messages/:id/process]
    E --> F[Saaras: transcribe]
    F --> G[Mayura: translate]
    G --> H[Speak: cloned voice or Bulbul]
    H --> I[105B: summary + reminders as validated JSON]
    I --> J[Prism: call-today score]
    J --> K[Update elders.last_contact_at]
    K --> L[Member sees lamp + thread]

    L --> M[Elder opens /e/:token]
    M --> N[Elder consent screen]
    N --> O[Listen / Reply / Show a paper]
    O --> P[POST /api/e/:token/reply]
    P --> E
```

The processing pipeline is in [`lib/pipeline.ts`](lib/pipeline.ts). Each step writes `pending | done | failed` to `messages.step_status`, so a failed step is retried without repeating the steps that already succeeded. A message becomes `ready`, and `elders.last_contact_at` moves, only after all six steps are done.

## Sarvam products

| Sarvam product | Feature | File path | How to try it |
| --- | --- | --- | --- |
| Saaras v4 (`saaras:v4`) | Transcribe member voice notes and elder replies | [`lib/sarvam/saaras.ts`](lib/sarvam/saaras.ts) | Record a voice note on `/elder/[id]`; read the transcript in the thread. |
| Sarvam Translate / Mayura (`mayura:v1`) | Translate member ↔ elder language | [`lib/sarvam/mayura.ts`](lib/sarvam/mayura.ts) | Set a parent's language different from yours, send a note, then open their `/e/[token]` page. |
| Bulbul v4 Flash (`bulbul:v4-flash`) | Speak translated notes, replies and papers | [`lib/sarvam/bulbul.ts`](lib/sarvam/bulbul.ts) | Tap **Listen** on the elder page, or **Listen to the paper**. |
| Sarvam 105B (`sarvam-105b`) | Summary and reminder extraction as strict JSON | [`lib/sarvam/sarvam105b.ts`](lib/sarvam/sarvam105b.ts) | Send a note that mentions a doctor visit; check the thread summary and the Reminders list. |
| Sarvam Prism (`sarvam-prism`) | Call-today score on every message — shown under the latest note on the thread ("Sarvam Prism · 72% call-today score") and on the home list ("Call today · 72%" when it is 50% or higher) | [`lib/sarvam/prism.ts`](lib/sarvam/prism.ts) | Send a note, wait for the pipeline, then read the pill under it. |
| Document AI (`sarvam-vision-v1`) | Read a photographed letter or prescription | [`lib/sarvam/documentAi.ts`](lib/sarvam/documentAi.ts) | On `/elder/[id]`, tap **Add a paper**; on `/e/[token]`, tap **Show a paper**. |
| Dictate | Turn a spoken note into editable text | [`lib/sarvam/dictate.ts`](lib/sarvam/dictate.ts) | On `/elder/[id]`, open **Type or dictate instead**, record under **Dictate a note**, then edit and send. |
| Token Factory (`glm5.3-flash`) | Three conversation starters | [`lib/sarvam/tokenFactory.ts`](lib/sarvam/tokenFactory.ts) | On `/elder/[id]`, tap **Suggest lines** and choose one. |
| Instant Voice Cloning | Read member notes in the member's own voice | [`lib/sarvam/voiceCloning.ts`](lib/sarvam/voiceCloning.ts) | `/settings` → **My voice** → record the consent sentence, tick consent, **Create my voice**, then send a voice note. Delete it from the same screen. |

All clients share [`lib/sarvam/http.ts`](lib/sarvam/http.ts): per-request timeout, one retry on 429/5xx, no retry on other 4xx or network errors, and safe logs (product, method, path, status, request id, code; never API keys, audio, transcripts or request bodies).

## Tech stack

- Next.js 15 App Router, React 19, TypeScript strict, Tailwind CSS 4
- Supabase Postgres, Auth (email magic link, cookie sessions via `@supabase/ssr`), private Storage
- Zod validation
- Sarvam APIs through typed server-only clients (no SDK dependency)
- Vitest for pipeline, transport and security tests
- Martel + Mukta, self-hosted with Latin and Devanagari subsets

## Setup from a fresh clone

```bash
git clone <repo-url> aangan
cd aangan
npm install
cp .env.example .env.local
# Fill .env.local (see the table below).
npm run db:push          # or paste supabase/migrations/0001_init.sql and 0002_security.sql
npm run seed             # demo family, private links, one-time sign-in link
npm run dev              # http://localhost:3000
```

In Supabase Auth → URL Configuration, add:

- `http://localhost:3000/auth/callback`
- `https://<your-production-domain>/auth/callback`

`npm run seed` prints one Maa link, one Papa link and one magic sign-in link. Those plaintext values are shown once; only token hashes are stored.

Other commands:

```bash
npm run typecheck
npm run build
npm test
npm run check:bundle     # after build: scans .next/static for server-only names/values
npm run check:sarvam     # real Sarvam API smoke check; spends credits
```

## Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | Build + server | Public URL used for magic-link redirects and new elder links. |
| `NEXT_PUBLIC_SUPABASE_URL` | Build + server | Supabase project URL. Public. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Build + server | Supabase anon key. Public. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only | Repository, Storage signing and Auth admin. Never in the client. |
| `SUPABASE_STORAGE_BUCKET` | Server only | Private bucket name; default `aangan`. |
| `AANGAN_SECRET` | Server only | Pepper for elder-token hashes and rate-limit keys. |
| `ELDER_LINK_TTL_DAYS` | Server only | Link lifetime; default and `.env.example` value are `30`. |
| `SARVAM_API_KEY` | Server only | Sarvam API subscription key. |
| `SARVAM_STT_MODEL` | Server only | Default `saaras:v4`. |
| `SARVAM_TRANSLATE_MODEL` | Server only | Default `mayura:v1`. |
| `SARVAM_TTS_MODEL` | Server only | Default `bulbul:v4-flash`. |
| `SARVAM_CHAT_MODEL` | Server only | Default `sarvam-105b`. |
| `SARVAM_PRISM_MODEL` | Server only | Default `sarvam-prism`. |
| `SARVAM_DOC_AI_MODEL` | Server only | Default `sarvam-vision-v1`. |
| `SARVAM_DICTATE_MODEL` | Server only | Optional; empty uses Dictate's current default. |
| `SARVAM_STARTERS_MODEL` | Server only | Default `glm5.3-flash`. |
| `SARVAM_TTS_SPEAKER_FEMALE` | Server only | Default `kavya_hi_conversational`. |
| `SARVAM_TTS_SPEAKER_MALE` | Server only | Default `shubh_hi_ecomm`. |
| `SEED_EMAIL`, `SEED_NAME`, `SEED_LANGUAGE` | Seed script only | Demo owner. |
| `SARVAM_CHECK_VOICE_SAMPLE` | Check script only | Optional path to your own 5–15 second WAV/MP3 for the voice-cloning check. |

## Database setup

Apply both migrations in order:

1. [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql): `profiles`, `elders`, `elder_links`, `messages`, `reminders`, `documents`, `voices`, foreign keys with `on delete cascade`, indexes, RLS policies, `handle_new_user` trigger and the private `aangan` Storage bucket.
2. [`supabase/migrations/0002_security.sql`](supabase/migrations/0002_security.sql): `rate_limits` table + `consume_rate_limit()` function, and `consents` table + policies.

All seven app tables have RLS enabled. `rate_limits` has RLS enabled with no policies (service-role/RPC only). The `aangan` bucket is private and has no public/anon policies; the server signs short-lived upload and download URLs. `profiles.id` references `auth.users.id`; deleting an Auth user cascades through every child row.

The seed script creates one Auth user, two elders, hashed links, sample messages, reminders and one paper result. It prints the plaintext links and a magic sign-in link once.

## Vercel deployment

See [`docs/DEPLOY_CHECKLIST.md`](docs/DEPLOY_CHECKLIST.md) for the full list. Short version:

1. Create the Supabase project, run both migrations, add the production `/auth/callback` URL, and confirm the `aangan` bucket is private.
2. Add every variable from `.env.example` in Vercel Project Settings. Mark `SUPABASE_SERVICE_ROLE_KEY`, `AANGAN_SECRET` and `SARVAM_API_KEY` as server-only.
3. Deploy. Build command `npm run build`, install `npm install`, Node 20+ (`engines` is set in `package.json`).
4. Processing routes already set `maxDuration`: messages process 60s, elder reply 60s, documents 60s, voice 60s, account delete 60s, starters/dictate 30s.
5. Run `npm run seed` locally against the production project, then test with two phones.
6. Run `npm run check:bundle` after the build and `npm run check:sarvam` with the real Sarvam key.

## Security and consent

- **Auth:** Supabase email magic link with PKCE and cookie sessions (`@supabase/ssr`). `middleware.ts` protects `/home`, `/elder/*`, `/settings/*` and member APIs on the server; handlers still call `requireProfile()` as a second check.
- **Elder links:** 32 random bytes, only a peppered SHA-256 hash stored, 30-day expiry, one link → one elder's thread. A member can revoke or regenerate from `/elder/[id]`; old links fail immediately. `/e/*` sends `Referrer-Policy: no-referrer` and `noindex`.
- **Data:** RLS on every table, private Storage bucket, signed upload URLs (120s) and signed download URLs (300s). Service-role and Sarvam keys are server-only.
- **Hardening:** database-backed rate limits per user, per hashed token and per hashed IP (`rate_limits` + `consume_rate_limit`); file type/size checks at sign time and again on the stored bytes; same-origin check on mutating API requests; CSP, HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy: microphone=(self), camera=(self), …`; logs contain no personal data.
- **LLM prompts:** transcripts, last messages, names and reminders are explicitly marked as untrusted data in the 105B and Token Factory system prompts; output is validated with Zod before it is stored.
- **Consent:** member consent screen at `/settings/consent`; elder consent screen at `/e/[token]/consent`. The elder page shows no messages and no reply/paper action until consent is recorded. Voice cloning has its own recorded consent sentence. Delete voice, revoke link, delete account and all tracked Storage files are available from the UI.

## Tests

```bash
npm test              # 31 tests: 7 pipeline, 6 Sarvam HTTP, 15 security, 3 storage
npm run check:bundle  # after npm run build
```

Covered in code:

- Pipeline with mocked Sarvam: all six steps, cloned voice, Bulbul fallback, failed-step retry without repeating transcription, invalid summary JSON rejected, written notes.
- Sarvam HTTP: one retry on 429/5xx, no retry on 400, timeout mapping, safe logging.
- Security: user A refused user B's elder/message/reminder; expired and revoked links fail; regenerated link works and old one fails; one link reaches one thread; elder consent gate; rate limit triggers and recovers; separate user/token/IP buckets; origin rules; protected path rules; stored file type/size checks.
- Client bundle scan: no `SARVAM_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `AANGAN_SECRET`, `ELDER_TOKEN_PEPPER` or their values in `.next/static`.

Not run here: real Sarvam calls (`npm run check:sarvam`), live Supabase RLS/migrations, seed against a real project, and the two-phone loop. See [`docs/TWO_PHONE_TEST.md`](docs/TWO_PHONE_TEST.md).

## Limitations

- No live deployment, demo video or authenticated screenshots yet; this environment has no Vercel/Supabase/Sarvam credentials and no physical phones.
- CSP uses `'unsafe-inline'` for scripts and styles because Next.js hydration is inline; a nonce-based CSP is future work.
- Rate-limit thresholds are conservative defaults and have not been tuned under real traffic.
- Document AI polling is bounded to 45 seconds; a very long scan can fail with a clear retry message.
- Voice cloning requires a real 5–15 second consent recording; the real check script skips it unless `SARVAM_CHECK_VOICE_SAMPLE` is set.
- Real RLS behavior is enforced by SQL policies, but this sandbox could not run a live Supabase project to exercise them.
- The two-phone test is written but not executed; see the open items in [`docs/BROKEN_THINGS.md`](docs/BROKEN_THINGS.md).

## Team

Rishikesh Singh — solo build.
