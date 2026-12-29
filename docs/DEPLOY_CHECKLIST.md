# Deploy checklist — Vercel + Supabase

## 0. Before deploying

- [ ] `npm install`
- [ ] `npm run typecheck`
- [ ] `npm test` (31 tests)
- [ ] `npm run build`
- [ ] `npm run check:bundle` → PASS, no server-only names/values in `.next/static`
- [ ] No `.env.local`, service key, Sarvam key or token is committed.

## 1. Supabase project

- [ ] Create a project and copy the project URL, anon key and service-role key.
- [ ] Run `supabase/migrations/0001_init.sql`, then `0002_security.sql` (SQL editor or `supabase db push`).
- [ ] Confirm tables: `profiles`, `elders`, `elder_links`, `messages`, `reminders`, `documents`, `voices`, `rate_limits`, `consents`.
- [ ] Confirm every table has RLS enabled. `rate_limits` should have no policies; `consents` has owner-only policies.
- [ ] Confirm function `consume_rate_limit(text, integer, integer)` exists and is executable by `service_role`.
- [ ] Confirm Storage bucket `aangan` exists, is **private**, and has no public/anon policies.
- [ ] Auth → URL Configuration → add `http://localhost:3000/auth/callback` and `https://<production-domain>/auth/callback`.
- [ ] Auth → Email: enable email provider and magic-link/OTP emails. Set the sender if using custom SMTP.
- [ ] Generate `AANGAN_SECRET` with `openssl rand -base64 32`; keep it stable across deploys (changing it invalidates existing link hashes and rate-limit buckets).

## 2. Vercel project

- [ ] Import the repo. Framework preset: Next.js. Node 20 or 22.
- [ ] Build command: `npm run build`. Install: `npm install`.
- [ ] Add env vars from `.env.example` for Production, Preview and Development as appropriate.
- [ ] `NEXT_PUBLIC_APP_URL` is the final public origin (for example `https://aangan.example`).
- [ ] `SUPABASE_SERVICE_ROLE_KEY`, `AANGAN_SECRET`, `SARVAM_API_KEY` are server-only (never prefixed `NEXT_PUBLIC_`).
- [ ] `ELDER_LINK_TTL_DAYS=30`.
- [ ] Confirm route `maxDuration` values in code: process 60s, elder reply 60s, documents 60s, voice 60s, account 60s, starters/dictate 30s.
- [ ] Deploy. If a custom domain is added, update `NEXT_PUBLIC_APP_URL` and the Supabase redirect URL, then redeploy.
- [ ] Optional: choose a region close to India (for example `bom1`) in Vercel project settings.

## 3. Seed and first sign-in

- [ ] Locally, with production env in `.env.local`: `npm run seed`.
- [ ] Save the printed Maa/Papa links and the magic sign-in link once. Only hashes are stored.
- [ ] Open the magic link on the member phone → lands on `/home` (or the `next` page requested).
- [ ] Open the Maa link on the elder phone → consent screen → Listen / Reply / Show a paper.

## 4. Post-deploy security checks

- [ ] `curl -I https://<domain>/` without a session → `307` to `/login` (the entry page).
- [ ] `curl -I https://<domain>/home` without a session → redirect to `/login?next=%2Fhome`.
- [ ] `curl -i https://<domain>/api/elders` without a session → `401 {"error":{"code":"unauthorized",...}}`.
- [ ] `curl -i -X POST https://<domain>/api/messages -H 'Origin: https://evil.example' -H 'Content-Type: application/json' -d '{}'` → `403 origin_mismatch`.
- [ ] `curl -I https://<domain>/e/<token>` → `Referrer-Policy: no-referrer`.
- [ ] `curl -I https://<domain>/login` → CSP, HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy: microphone=(self), camera=(self)`.
- [ ] On `/elder/[id]`: Regenerate link → old link fails, new link opens the same elder only. Revoke link → both old and new fail.
- [ ] On `/settings`: member consent link works; My voice create + delete works; delete account removes rows and tracked files.
- [ ] Run `npm run check:sarvam` locally with the real key and, if available, `SARVAM_CHECK_VOICE_SAMPLE`.
- [ ] Run `npm run check:bundle` against the final build.
- [ ] Complete `docs/TWO_PHONE_TEST.md`.

## 5. Rollback

- [ ] Vercel: promote the previous deployment.
- [ ] Supabase: migrations are additive; do not drop tables to roll back application code. If `0002_security.sql` must be removed, drop `consents`, `rate_limits`, and `consume_rate_limit` only after the previous deployment no longer calls them.
