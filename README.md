# Smart Roster

A roster planner for an operations team that looks after many client brands. It builds a monthly roster, checks that every brand is covered, and explains problems in plain words instead of hiding them.

**Live app:** https://smart-roster-taupe.vercel.app/
**Built for:** Datastraw tech internship assessment, "Smart Roster Management System"

> Built with AI-assisted development (Claude). I specified the requirements from the assessment, reviewed the logic and tested the behaviour.

## What it does

- **Team setup:** 32 employees, 4 pods with pod leads, 25 brands (20 single-person), processes (CS, ACC, NDR, Retention). People can work on several brands and processes. Add, edit and remove everything from the Setup pages, with no code changes.
- **Client rules:** three brand calendars (365 days, holidays off, Sundays and holidays off), people needed per process and per weekday, a fixed weekly-off day per person, shifts per process.
- **Monthly roster:** one weekly off per full week, no more than 6 working days in a row, leaves, half-days, comp-offs and public holidays respected.
- **Conflict detection:** coverage gaps (with reasons), rule warnings, workload overload, shift clashes, fixed-off violations. Mandatory rules block publishing. Preferences are listed but do not block.
- **Five views:** everyone, by pod, by brand, by process, by person. Click any day to edit it by hand; the roster re-checks immediately.
- **Handling change:** add a leave and the gap appears at once, with who is unavailable and why, plus suggested cover (same pod first). "Assign" gives a person the cover.
- **Optional features included:** preference-based weekly offs, fairness by rotation, backup recommendations, in-app notifications (including "published roster changed"), CSV export, AI explanation of conflicts, dynamic add of brands, pods and processes.

## Run it locally

```
npm install
npm run dev
```

Open http://localhost:5173.

Create `.env.local` (copy `.env.example`) and fill in:

```
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
GEMINI_API_KEY=
```

- **Supabase** stores the state. Create a table `app_state` with columns `id` (int8, primary key) and `state` (jsonb), add a row with `id = 1`, and enable a read/write policy for the anon role. Without Supabase the app still works and saves to the browser only (it shows an "Offline" banner).
- **Gemini** powers "Explain with AI". The key is used only by the serverless function `api/explain.js`, so it works on Vercel, not on plain `npm run dev`. Without a key the button shows a plain fallback text.

Deploy: import the repo in Vercel (Vite preset) and add the three variables.

## Project layout

```
src/data/sampleData.js     sample team, brands, rules, leaves
src/logic/generateRoster.js  planner and coverage checker
src/shared.jsx             analysis shared by all screens
src/App.jsx                layout, notifications, saving
src/Roster.jsx             schedule screen
src/Manage.jsx             setup tables
src/db.js                  Supabase load/save
api/explain.js             AI explanation endpoint
```

## Tell us how you think

**1. How did you model the data?**
Plain records: employees, pods (with a lead), brands (in a pod), processes (calendar, shift, people needed per weekday), assignments (person to process, primary or backup), leaves, holidays and approved covers. The brand calendar sits on the process, separate from employee schedules. Only each person's weekly offs are saved; coverage and gaps are recomputed every time, so they never go stale.

**2. How does generation and constraint checking work?**
The planner gives each person one weekly off per full week, choosing the day that least hurts coverage (and respecting fixed and preferred days, max 6 days in a row), then a repair pass fixes gaps. A coverage checker then walks every day: primaries, then backups, then approved covers, and records a gap with reasons if a process is short. The same checker validates manual edits.

**3. Single-person versus multi-person brands?**
Single-person brands get a backup in the same pod, and the planner avoids offs the backup cannot cover. Multi-person brands set people needed per process and weekday, and offs are staggered between partners.

**4. The only person for a brand is unavailable?**
The backup covers and the day is marked "backup cover". If nobody can, it becomes a gap that names who is unavailable and why, and suggests up to three free people (same pod first). Publishing stays blocked until it is fixed.

**5. Conflicting requirements or insufficient staffing?**
Rules are mandatory (coverage, weekly off, 6-day limit, workload, shifts, fixed off) or preferences. Conflicts are shown with reasons, never hidden. Mandatory ones block Publish; preference misses are only listed.

**6. Automated versus human control?**
Automated: planning, checking, conflict detection, cover suggestions, notifications. Human: leave approval, assigning cover, manual edits and publishing. Nothing changes a published roster silently.

**7. If the team and brand count doubled?**
The checker scales fine. I would replace the greedy planner with a constraint solver (OR-Tools), use proper database tables instead of one JSON record, add login and permissions, and run generation as a background job.

**8. One more week?**
Approval flow for pod leads, comparison of alternative plans, a fairness view of weekly offs, real shift times, email notifications, Excel export and automated tests.

## Assumptions and limitations

- A week runs Monday to Sunday and belongs to the month its Sunday falls in. Days before the first Monday are treated as a partial week.
- Shifts are labels (Morning, Evening, Night), not clock times. One person cannot work two different shifts in one day.
- Availability comes from leaves, half-days and comp-offs and a fixed weekly off; there is no separate "unavailable weekdays" setting.
- The planner is a rule-based heuristic with a repair pass, not an optimal solver. On the sample data it produces no gaps without leaves; it can still leave a gap that a smarter search might avoid.
- No login: the database uses an open anon policy and one shared record. Fine for a demo, not for production.
- Notifications are in-app only. Publish is a simple lock, not a multi-step approval.
- Not included: comparison of alternative plans, approval workflow, Excel/Google Sheets export, automatic re-planning of weekly offs after a leave (gaps update instantly; weekly offs re-plan with "Build Roster").