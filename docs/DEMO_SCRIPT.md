# 2-minute demo video script

**Goal:** show the core loop first, then the safeguards. Record in portrait, 360–430 px wide, on two phones or one phone + one browser window. No voice-over needed; captions on screen are enough.

| Time | Shot | On screen | Caption / narration |
| --- | --- | --- | --- |
| 0:00–0:12 | Member home, `/home` | Two round lamps: Maa bright, Papa dimmer. Text: “You last spoke 6 days ago.” | “Distance is loud. Aangan makes it easy to call family more.” |
| 0:12–0:28 | `/elder/maa` | Tap the big record button, speak for a few seconds, tap stop, preview appears, tap **Send to Maa**. | “A 30-second voice note. No typing.” |
| 0:28–0:40 | Same screen, processing → thread | Thread entry appears with transcript, Hindi translation and an audio button. | “Saaras transcribes it. Mayura translates it. Bulbul speaks it in Maa's language.” |
| 0:40–0:55 | Elder phone, `/e/<token>` | Consent screen first: **I understand and consent**. Then the elder page: huge text, **Listen**, **Reply**, **Show a paper**. Tap **Listen**; audio plays. | “Maa opens one private link. No app. No password. One consent screen, then one huge Listen button.” |
| 0:55–1:12 | Elder phone | Tap **Reply**, record, stop, **Send reply**. Confirmation appears. | “She taps Reply and speaks. That's the whole interface.” |
| 1:12–1:30 | Member phone, `/elder/maa` | Refresh: Maa's reply in English, summary line, reminder list, **Listen to Maa's reply** plays. | “Back on the phone: her reply in my language, a short summary, and the doctor visit saved as a reminder.” |
| 1:30–1:42 | Member phone, `/home` | Maa's lamp is bright; text says “You last spoke today.” | “The lamp stays bright after a recent talk. It dims as the days pass.” |
| 1:42–1:55 | Member phone, `/settings` and `/elder/maa` link controls | Show **My voice** consent + delete; show **Regenerate link** / **Revoke link**; show **Delete account**. | “My voice is opt-in and deletable. Any private link can be revoked in one tap. Delete account removes every lamp, note, paper and file.” |
| 1:55–2:00 | End card | Aangan wordmark + “Call family more.” | “Aangan. Call family more.” |

## Recording notes

- Show the core loop (0:00–1:30) before any settings or security screens.
- If a real API call takes longer than the shot, keep the processing state on screen and cut the wait; do not fake a result.
- If voice cloning is not set up, skip that part of the 1:42 shot and show only delete voice + link controls.
- Keep the consent screen in the video; it is part of the elder's first-run flow.
