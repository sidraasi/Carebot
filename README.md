# CareBot — AI Clinic Booking Assistant

Team: **The black hats** (Infinity Hack 2026). Fictional clinic: ShifaCare Family Clinic, Islamabad.

Patients log in and chat in English or Roman Urdu to book, reschedule or cancel.
CareBot checks the real schedule, shows a confirmation card (old vs new), and only
changes anything after **Confirm**. Reception sees every appointment, filters by
doctor/date, a change-history log, and a **Reset demo data** button.

## Tech stack
- Frontend: single-page HTML/CSS/JS embedded in the server file (teal/white UI)
- Backend: Node.js built-in `http` only — zero dependencies
- AI layer: deterministic language understanding (intent/doctor/date/time, EN + Roman Urdu);
  all safety rules (working hours, no double-booking, confirmation, privacy) are enforced
  by backend code and re-checked at Confirm
- Database: JSON file with atomic writes. On Vercel it lives in `/tmp` (ephemeral):
  seed data is created on first run and the Reception **Reset demo data** button
  restores the exact seed state before judging. For production, swap in Postgres/Supabase.

## Run locally
```bash
npm start          # http://localhost:3000
```

## Deploy (Vercel, free, no card)
1. Push this repo to GitHub.
2. vercel.com → **Add New… → Project** → Import the `Carebot` repo.
3. Framework Preset: **Other**. Root Directory: `./`. No build command needed.
4. Environment Variables: `CLINIC_TODAY` = `2026-12-15`
5. **Deploy**. Turn off Deployment Protection if prompted so judges can open the link.

`vercel.json` rewrites every route to the serverless function in `api/index.js`.

## Environment variables
- `CLINIC_TODAY` — fixed demo date, `2026-12-15` (shown on screen)
- `PORT` — local only (Vercel sets its own)
- `TOKEN_SECRET` — optional login-token signing secret

## Demo logins (password for all: `Demo123!`)
- reception@shifacare.test — Reception/admin (all appointments, filters, history, Reset)
- bilal@shifacare.test — Bilal Hassan (Dr Nadia, Thu 17 Dec 11:00)
- usama@shifacare.test — Usama Tariq (Dr Kashif, Wed 16 Dec 16:00)
- rabia@shifacare.test — Rabia Anwar (Dr Amna, Thu 17 Dec 11:00)
- hira@shifacare.test — Hira Siddiqui (no appointments)
- nadia@ / kashif@ / amna@shifacare.test — bonus doctor logins (own schedule only)

Doctors: Dr Nadia Rehman (GP, Mon–Fri 10:00–13:00), Dr Kashif Mir (Dentist,
Mon/Wed/Fri 15:00–18:00), Dr Amna Farooq (Paediatrician, Tue/Thu 11:00–14:00).
Clinic closed Sat/Sun, 30-minute slots. Demo today: Tuesday 15 December 2026.

## Links
- Live app: _add Vercel URL here_
- Demo video: _add link here_
- GitHub repo: https://github.com/sidraasi/Carebot

## Known limitations
- Serverless `/tmp` storage is ephemeral: a cold start re-seeds demo data
  (use Reception → Reset demo data before testing). Production would use a hosted DB.
- Language understanding is rule-based (EN + Roman Urdu), not a hosted LLM,
  so it works offline/free with no API key or rate limits.
