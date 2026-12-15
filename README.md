# CareBot — ShifaCare Family Clinic (Netlify deploy)

Team: The black hats · Infinity Hack 2026

AI clinic booking assistant: patients chat in English / Roman Urdu to book,
reschedule or cancel; a confirmation card appears before any change; the
Node.js backend enforces working hours, no double-booking and privacy.
Reception sees all appointments + change history and can reset demo data.

## Deploy on Netlify (free, no card)
1. Go to netlify.com and sign in with GitHub.
2. **Add new site → Import an existing project → GitHub** and pick the
   `Carebot` repo.
3. Build settings: Build command **empty**, Publish directory **public**
   (netlify.toml already sets this + the functions folder + redirect).
4. Environment variable: `CLINIC_TODAY` = `2026-12-15`
   (also set in netlify.toml).
5. **Deploy site**. You get a live link like `carebot-xxxx.netlify.app`.
6. Open the link, log in as reception and press **Reset demo data** once
   so judges start from the clean seed.

## Files to upload to the GitHub repo
- `netlify/functions/api.js` (the whole app as a Netlify Function)
- `netlify.toml`
- `package.json`
- `public/index.html`
- `README.md`

## Demo logins (password `Demo123!`)
reception@shifacare.test · bilal@shifacare.test · usama@shifacare.test ·
rabia@shifacare.test · hira@shifacare.test · nadia@ / kashif@ / amna@shifacare.test

## Notes / limitations
- Database is a JSON file in `/tmp` on Netlify (ephemeral): seed is created
  on first run; Reception → Reset demo data restores the 3 seed appointments.
- Demo "today" is fixed: Tuesday 15 December 2026 (CLINIC_TODAY).
- Zero dependencies; Node >= 18.
