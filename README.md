# Whisper Healthcare: voice-first doctor appointments for India

A working prototype of a **voice-first web and mobile app (installable PWA)**, with a **Next.js + React** frontend and an Express API. Any Indian patient can **book and verify** an appointment with a specific doctor at a specific hospital or diagnostic centre by **speaking in their own language**. The app turns the speech into structured English for the hospital and replies by voice in the patient's language.

> Demo data only: hospital names are realistic placeholders and every doctor is fictional. No real hospital is connected.

## Quick start

```bash
npm install
npm run dev          # development with hot reload: http://localhost:3000
npm run build        # production build of the React frontend
npm start            # production server (after build)
npm test             # 27 tests: parsing in 11 languages, dialog flows, booking safety
```

One Node process serves both: `/api/*` goes to Express (`server/`), every other path is rendered by Next.js (`app/`, `components/`).
Tested on Node 27 (pre-release). The server includes a small shim because Node 27 gives `req.headers` a null prototype that Next.js 16 doesn't expect; Node 22/24 LTS is recommended.

Open it in **Chrome or Edge** (desktop or Android), pick a language, tap the big mic and speak, for example:

| Language | Say |
|---|---|
| Hindi / Hinglish | *Mujhe kal subah Apollo Hospital mein Dr. Sharma ke saath appointment chahiye* |
| Bengali | *Amar Baba-r jonno Ruby General Hospital-e Dr. Sen-er slot ache kina dekho* |
| Tamil | *நாளை காலை 10 மணிக்கு அப்போலோ சென்னை டாக்டர் ராமன்* |
| Telugu | *రేపు సాయంత్రం 5 గంటలకు అపోలో హైదరాబాద్ డాక్టర్ రెడ్డి* |

Then answer the follow-ups ("Delhi wala", "pehla", "heart doctor") and say **"Confirm"** / "haan" / "হ্যাঁ" / "ஆமாம்".
No microphone? Tap a "Try saying" example or type. For a hands-free demo link: `/?lang=bn&say=<phrase>&say=confirm`.

**Optional AI translation:** set `ANTHROPIC_API_KEY` and Claude (`claude-opus-5-5`, override with `CLAUDE_MODEL`) translates and extracts details from free-form, code-mixed speech. Without a key, the offline rule engine does the work. Force one engine with `NLU_ENGINE=claude|rules`.

## How the brief maps to the build

| Brief | Where / how |
|---|---|
| **Step 1:** one big mic button or wake phrase | `components/BookingApp.jsx` + `MicButton.jsx`: giant mic, auto-listen after each reply, optional hands-free "Namaste / Hello doctor" mode |
| **Step 2:** transcribe, translate to structured English, query live schedule | Browser speech recognition in 11 locales → `server/nlu.js` (offline) and/or `server/llm.js` (Claude) → `server/resolver.js` (directory match) → `server/hms.js` (live roster) |
| **Step 3:** slot available → spoken reply + English card; else 2 nearest slots | `DialogEngine.offerSlots` in `server/dialog.js`; replies from `server/i18n.js` |
| **Step 4:** verbal confirm → verified booking ID + token, replay, share via SMS/WhatsApp | `DialogEngine.book` re-checks the slot against the hospital system before committing; check-digit booking ID; slip with Replay / WhatsApp / SMS / Share / Verify |
| Dual-layer feedback | Every reply has a native-language spoken text and its English twin; high-contrast English cards for receptionists and family |
| Background noise | Browser noise suppression + ambient dB reading + recognizer confidence → "I heard background noise, please repeat the doctor's name" |
| Accents and code-switching | One romanizer for all 10 Indic scripts plus sound-alike matching, so "शर्मा", "শর্মা", "சர்மா" and "Sharma" all match. Mixed Hinglish/Tanglish needs no language toggle |
| Misheard input and ambiguity | Two Dr. Roys, several Apollo branches, two "Ruby" hospitals → a short spoken question; answer with "first one", "Salt Lake branch" or "heart wale" |
| Verification | `/verify?id=WH-XXXX-XXXX` (`app/verify`) re-checks the booking against the live roster (for reception desks) |
| Success metrics | `GET /api/metrics`: voice-only completion rate, median seconds to booking, share under 60 s |

### The main risk: stale schedules and misheard names
- **No false confirmations.** The final booking re-checks the slot against the live hospital roster in one step. If another channel took it, the app says so and offers the nearest alternatives. Tested in `test/dialog.test.js`.
- **Slots are held while the patient decides.** An offered slot is held for 3 minutes, so two patients can't be offered the same one.
- **Mandatory two-way confirmation.** Nothing is booked until the patient hears the doctor, hospital, date and time read back and says or taps "Confirm".
- **Names must match the directory.** Speech and Claude output are both re-matched against the hospital directory. Short names (Sen, Roy, Das) must match exactly, ties trigger a clarifying question, and near misses trigger "Did you mean Dr. X?". A doctor made up by the model is rejected (tested).
- **Replies are fixed templates filled with hospital-system data.** They are never free-form AI text, so the voice can't claim something the system didn't return.

## Architecture

```
Browser: Next.js + React (PWA)              Node server (Express API)
──────────────────────────────              ──────────────────────────────────────────
mic → noise reading → SpeechRecognition ──► /api/turn
      (hi-IN, bn-IN, ta-IN … or-IN)            ├─ nlu.ruleParse   (offline, 11 languages)
                                               ├─ llm.ClaudeNLU   (optional translation + JSON fields)
                                               ├─ resolver        (sound-alike directory match, ties → ask)
                                               ├─ dialog          (collect → clarify → offer → done)
                                               └─ hms.MockHMS     (roster, holds, atomic book, verify)
speechSynthesis ◄── reply {native text, English, cards, options, schedule}
```

## Production path (what changes after the prototype)
- **Speech recognition.** Browser recognition language coverage varies by device (Odia and Punjabi are patchy). For production, stream the noise-suppressed mic audio to an Indic speech model (e.g. Bhashini, AI4Bharat IndicConformer) through the same `/api/turn` contract.
- **Voice output.** Many desktops have no Indic voices; the app falls back to on-screen text and says so. Production would use server-side Indic speech synthesis.
- **Hospital system.** Swap `MockHMS` for a real adapter (FHIR `Slot`/`Appointment`, ABDM, or a vendor API) with the same `getSchedule / hold / book / verify` methods.
- **SMS/WhatsApp.** Today the slip is shared through the phone's share links. Production would send it automatically through an SMS / WhatsApp Business provider.
- **Language review.** Reply templates and keyword lists (`server/i18n.js`, `server/lexicon.js`) are prototype translations. Have native speakers review them before launch.
- **Storage.** Sessions and metrics are in memory; bookings persist to `data/bookings.json`. Use a database and add consent and privacy handling (DPDP Act) for patient data.

## Project layout

```
server/  index.js (HTTP API) · dialog.js (state machine) · nlu.js · llm.js · resolver.js
         phonetic.js (Indic romanizer + fuzzy match) · lexicon.js · i18n.js · hms.js · directory.js · timeutil.js
app/         layout.jsx · page.jsx (booking) · verify/page.jsx · globals.css      (Next.js App Router)
components/  BookingApp.jsx (state, speech in/out, hands-free) · MicButton · LanguagePicker · AssistantBubble
             OptionsCard · OfferCard · BookingSlip · UnderstoodCard · ScheduleCard · TrySaying · SettingsPanel · VerifyBooking · ui
lib/         api.js · speech.js (voices, noise reading) · samples.js
public/      icon.svg · manifest.webmanifest · sw.js   (static assets only)
test/    dialog.test.js · nlu.test.js · llm.test.js
```
