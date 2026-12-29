# Broken things — audit before fixing

This list was written after reading the actual v2 code, before changing it. “Fixed” means code changed and a local check passed; it does **not** mean a live Supabase/Sarvam/phone run happened.

## Found and fixed in code

| # | What was broken / missing | Where | Fix | Local evidence |
| --- | --- | --- | --- | --- |
| 1 | `/home`, `/elder/*`, `/settings` had no server-side auth gate; pages were client-only and relied on API redirects. | Pages + API | `middleware.ts` protects pages and member APIs; handlers still call `requireProfile()`. | curl: `/home` → 307 `/login?next=%2Fhome`; `/api/elders` → 401. |
| 2 | Elder link TTL defaulted to 365 days. | `lib/server/env.ts`, `.env.example` | Default changed to 30; env example set to 30. | Code inspection + tests use explicit future/past dates. |
| 3 | Members could not revoke or regenerate a link. | repo + routes + UI | `revokeElderLinks`, `POST/DELETE /api/elders/[id]/link`, `ElderLinkControls` on `/elder/[id]`. | `tests/security.test.ts` old link fails after revoke/regenerate; new link works. |
| 4 | `/e/*` had no no-referrer policy. | `next.config.ts`, elder layout | Per-path `Referrer-Policy: no-referrer` + metadata. | curl `/e/<token>` shows `no-referrer`. |
| 5 | No database-backed rate limits. | migration 0002, repo, `lib/rate-limit.ts`, routes | `rate_limits` table + `consume_rate_limit()` RPC; per-user, per-hashed-token and per-hashed-IP buckets on expensive/mutating routes. | `tests/security.test.ts`: 3rd call → 429, next window recovers, token/IP buckets are separate and hashed. |
| 6 | No origin check on changes. | middleware | Same-origin / `Sec-Fetch-Site` check on all mutating `/api/*`; `Origin: evil` → 403. | curl POST with evil Origin → 403; unit test. |
| 7 | No CSP or security headers. | `next.config.ts` | CSP, HSTS, nosniff, frame deny, referrer policy, Permissions-Policy allows mic/camera on self only. | curl headers; headless browser loads landing/login under CSP. |
| 8 | Logs could include provider/DB error messages. | `lib/sarvam/http.ts`, `lib/pipeline.ts`, `lib/storage.ts`, `lib/db/supabase.ts`, `lib/server/api.ts`, `lib/server/log.ts` | Removed message fields; log only product, method, path, status, request id, code, step, message id. | Existing HTTP logging test still passes; grep review. |
| 9 | Transcripts / last messages / reminders were passed to 105B and Token Factory without an explicit untrusted-data instruction. | `lib/sarvam/sarvam105b.ts`, `lib/sarvam/tokenFactory.ts` | System prompts now mark all user-supplied fields as untrusted data and forbid following instructions inside them; inputs truncated. | Code review; no live prompt-injection test. |
| 10 | No elder consent screen; elder actions were allowed without consent. | migration 0002, repo, routes, `/e/[token]/consent` | `consents` table; `GET /api/e/[token]` returns no messages until consented; reply/paper/upload require consent; consent screen added. | Unit test `requireElderConsent`; public view gate code review. |
| 11 | No member consent screen. | `/settings/consent`, `/api/consent/member`, Settings section | Member consent text, version, grant and status. | Build/typecheck; no live run. |
| 12 | Signed download URLs lived for 1 hour. | `lib/storage.ts` | Default shortened to 300 seconds. | Code inspection. |
| 13 | File checks trusted declared type/size at sign time. | `lib/upload-rules.ts`, pipeline, documents, dictate, voice | Stored bytes are re-checked for type, size and non-empty before Sarvam sees them. | Unit test `assertStoredFileAllowed`. |
| 14 | No automated check that server-only names/values are absent from the client bundle. | `scripts/check-client-secrets.mjs`, `npm run check:bundle` | Scans `.next/static` for forbidden names and env values. | Run after build: PASS, 49 files. |
| 15 | Middleware imported `@supabase/ssr` into Edge with realtime-js warnings. | build output | Warnings only; auth path still builds and redirects/401s correctly locally. Not removed. | Build warnings observed; local middleware checks pass. |
| 16 | **Reported bug:** on localhost, `/login` showed “Checking your session…” forever. Root cause: production-only CSP (`script-src 'self' 'unsafe-inline'`, no `'unsafe-eval'`) blocked Next.js development HMR scripts, so React never hydrated and the session effect never ran. The session check also had no timeout. | `next.config.ts`, `app/login/page.tsx`, `middleware.ts` | CSP builder now adds `'unsafe-eval'` and localhost websockets only when `NODE_ENV !== production`; login form renders immediately; session check has an 8s timeout; Supabase config/unreachable errors show a Retry button. | Dev browser: form visible immediately, no CSP page errors; Retry click works; production build CSP still has no `'unsafe-eval'`. |

| 17 | **Found while running the server:** a mutating request from `http://127.0.0.1:3000` got `403 origin_mismatch`, because `request.nextUrl.origin` keeps the configured hostname (`localhost`) instead of the Host header the browser used. | `lib/security/rules.ts`, `middleware.ts` | `requestOriginFromHeaders()` builds the request origin from `Host` / `X-Forwarded-Host` + proto; used by the same-origin check. | curl: `Origin: http://127.0.0.1:3100` → 401 (passes the origin check), `http://localhost:3100` → 401; unit tests for both and for Vercel proxy headers. |

## Still open / not verified

| Item | Status | Why / what to do |
| --- | --- | --- |
| Live Vercel deployment | Not done | No Vercel credentials/domain here. Follow `docs/DEPLOY_CHECKLIST.md`. |
| Live Supabase migrations + RLS behavior | Not run | No Supabase project here. Apply 0001 + 0002 and test with two real users. |
| Two-phone core loop | Not run | No deployment and no physical phones here. Script: `docs/TWO_PHONE_TEST.md`. |
| Real Sarvam API calls (`npm run check:sarvam`) | Not run | No `SARVAM_API_KEY` here. Script exists and fails cleanly without a key. |
| Real voice cloning with consent sample | Not run | Requires `SARVAM_CHECK_VOICE_SAMPLE` with your own 5–15s recording. |
| `prism_score` visible in UI | Fixed | Shown under the latest note on `/elder/[id]` ("Sarvam Prism · 72% call-today score") and on `/home` as "Call today · 72%" when it is 0.5 or higher. |
| Nonce-based CSP | Not implemented | Current CSP uses `'unsafe-inline'` for Next hydration/styles. |
| Rate-limit thresholds under real traffic | Not tuned | Defaults are conservative; adjust after observing usage. |
| Edge Runtime warnings from Supabase realtime-js | Not eliminated | Build warnings; middleware auth path works locally without env. Recheck on Vercel. |
| Delete-account cleanup of orphan uploads | Fixed | `ObjectStorage.list()` sweeps `messages/`, `voices/`, `dictate/`, `replies/` and `documents/` folders for the owner and removes files no record points at (`tests/storage.test.ts`). |
| `toElderPublicViewDto` docs audio URLs for seed papers | No audio file | Seed documents have no `audio_path`; Listen is hidden. Real uploads create TTS audio. |
