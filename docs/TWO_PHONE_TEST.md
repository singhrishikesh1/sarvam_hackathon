# Two-phone test — member phone + elder phone

**Status in this sandbox: NOT RUN.** There is no live deployment, no Supabase project, no Sarvam key and no physical phones here. This is the script to run after `docs/DEPLOY_CHECKLIST.md`. Record failures in `docs/BROKEN_THINGS.md` before changing code.

## Setup

- Phone A (member): signed in with the magic link on the production domain.
- Phone B (elder): no account; opens the printed `/e/<token>` link in a private browser window.
- Both phones on mobile data or Wi-Fi; microphone permission available.

## Core loop

| # | Phone | Action | Expected |
| --- | --- | --- | --- |
| 1 | A | Open `/home` | Lamps show Maa and Papa; text includes “You last spoke …”. |
| 2 | A | Open Maa → record a 10-second note → stop → Send | Button shows Sending… then thread shows the note; no error. |
| 3 | A | Wait for the thread entry | Transcript appears; translated text appears; an audio play button appears. |
| 4 | B | Open Maa link | Consent screen appears first. Tap **I understand and consent**. |
| 5 | B | On `/e/<token>` | Latest message text is very large; **Listen** plays real audio. |
| 6 | B | Tap **Reply**, record 8 seconds, stop, Send | Confirmation: “Your reply has reached …”. |
| 7 | A | Refresh `/elder/<maa-id>` | Maa's reply appears in English; summary appears; audio plays; at least one reminder appears if she mentioned one. |
| 8 | A | Open `/home` | Maa's lamp is bright; text says “You last spoke today.” |

## Link controls

| # | Phone | Action | Expected |
| --- | --- | --- | --- |
| 9 | A | `/elder/<maa-id>` → **Regenerate link** | New URL shown once; old link on B now shows expired. |
| 10 | B | Reload old link | “This link has expired.” |
| 11 | B | Open new link | Same Maa thread only; no other elder's messages. |
| 12 | A | **Revoke link** | New link now fails on B. |
| 13 | A | **Regenerate link** again | Only the newest link works. |

## Papers, dictate, starters, voice

| # | Phone | Action | Expected |
| --- | --- | --- | --- |
| 14 | A | `/elder/<maa-id>` → **Add a paper** → choose a clear photo/PDF | Document AI text appears; translated text appears; Listen plays. |
| 15 | B | **Show a paper** → choose a photo | Same result appears on the elder page. |
| 16 | A | **Type or dictate instead** → record under **Dictate a note** | Editable text appears; can edit and send. |
| 17 | A | **Suggest lines** → choose one | Three starters; chosen line fills the writing pad. |
| 18 | A | `/settings` → **My voice** → record consent 6–10s → tick consent → Create | Voice becomes ready; send another voice note and confirm it uses the cloned voice. |
| 19 | A | **Delete my voice** → confirm | Voice is removed; new notes use Aangan's Bulbul voice. |
| 20 | A | `/settings/consent` | Member consent can be read and given; status updates in Settings. |
| 21 | A | Delete account → confirm | Redirected to `/`; `/home` redirects to `/login`; old links fail. |

## Rate limit / abuse checks (optional, can be done with curl)

- Send 21 messages in 5 minutes as one user → the 21st should return `429 {"error":{"code":"rate_limited",...}}` with `Retry-After`.
- Post 21 replies on one elder token in 10 minutes → `429 rate_limited`.
- Spoof `Origin: https://evil.example` on any POST/PATCH/DELETE → `403 origin_mismatch`.

## Result

| Check | Result | Notes |
| --- | --- | --- |
| Core loop (1–8) | Not run | |
| Link controls (9–13) | Not run | |
| Papers/dictate/starters/voice (14–20) | Not run | |
| Delete account (21) | Not run | |
| Rate limit/origin | Not run on live | Origin and middleware checked locally with curl |
