# CareBot — AI Clinic Booking Assistant

Team: **The black hats** · Infinity Hack 2026 · ShifaCare Family Clinic, Islamabad

Patients log in and chat in English or Roman Urdu to book, reschedule or
cancel appointments. The assistant checks the real schedule, shows a
confirmation card (old vs new), and only changes anything after Confirm.
Reception sees every appointment and the full change history.

## Tech stack
- **Cloudflare Workers** — single `src/index.js` fetch handler, zero dependencies
- Frontend embedded in the Worker (served at `/`)
- "AI" layer: deterministic language understanding (English + Roman Urdu)
- Backend rules: working days/hours, 30-minute slots, no double-booking
  (uniqueness on doctor + start_time, re-checked at Confirm), no change
  without confirmation, privacy by signed session token (WebCrypto HMAC)

## Deploy (Cloudflare dashboard)
1. Push this folder's files to the GitHub repo (`src/index.js`,
   `wrangler.toml`, `package.json`, `README.md` at repo root).
2. dash.cloudflare.com → **Workers & Pages → Create → Import a repository**
   (Connect to Git) → choose the `Carebot` repo.
3. Deploy command: `npx wrangler deploy` (build command: leave empty).
4. Deploy — live link looks like `https://carebot.<account>.workers.dev`.
5. Open the link, log in as reception, press **Reset demo data** once so
   judges start from the clean seed.

Local dev: `npm run dev` · Manual deploy: `npm run deploy`

## Environment variables
- `CLINIC_TODAY=2026-12-15` (in `wrangler.toml` `[vars]`) — fixed demo date,
  shown on screen; all relative dates ("tomorrow", "parson", "Friday")
  are computed from it.
- Optional: `TOKEN_SECRET`, `CHAT_DELAY_MS`.

## Demo logins (password for all: `Demo123!`)
- reception@shifacare.test — reception/admin (all appointments, filters,
  change history, Reset demo data)
- bilal@shifacare.test — Bilal Hassan (Dr Nadia, Thu 17 Dec 11:00 AM)
- usama@shifacare.test — Usama Tariq (Dr Kashif, Wed 16 Dec 4:00 PM)
- rabia@shifacare.test — Rabia Anwar (Dr Amna, Thu 17 Dec 11:00 AM)
- hira@shifacare.test — Hira Siddiqui (no appointments)
- nadia@ / kashif@ / amna@shifacare.test — doctors (own schedule only)

## Known limitations
- State is **in-memory per Worker isolate** (Workers have no filesystem):
  it is seeded on first request, Reception **Reset demo data** restores the
  seed, but state resets when the isolate recycles or on redeploy, and
  parallel isolates don't share state. Fine for the judged demo; production
  would use Cloudflare D1/KV.
- Language understanding is rule-based (no external LLM), tuned for the
  clinic's booking vocabulary in English + Roman Urdu.

Live link: _add after deploy_ · Demo video: _add link_
