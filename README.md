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
Plain records: employees (pod, hours per day, fixed weekly off, preferred weekly off, max workload), pods (with lead), brands (belong to a pod), processes (belong to a brand: calendar, shift, people needed per weekday), assignments (person to process, primary or backup, with a load value), leaves (full day, half day, comp-off), holidays, and manager-approved covers. Brand calendars live on the process, separate from employee schedules, so a brand can be closed while a person is still rostered. The saved roster is only the weekly offs per person; everything else (who works what, gaps) is recomputed from the rules each time, so it never goes out of date.

**2. How does generation and constraint checking work?**
Two steps. First, a planner gives each person one weekly off per full week. It scores each day (would this break a brand, is a partner already away, is it their preferred day, is it their fixed day) and picks the cheapest, keeping runs to 6 working days. A repair pass moves offs to remove gaps. Second, a coverage checker walks every day: primaries first, then backups using spare capacity, then approved covers. If a process has fewer people than required it records a gap with a reason per unavailable person. The same checker runs after every manual edit, so manual changes are validated the same way.

**3. How do you handle single-person brands versus multi-person brands?**
A single-person brand has a backup (the next single-person employee in the pod). The planner avoids giving the main person an off on a day the backup cannot cover, and the checker uses the backup automatically and marks the day as "backup cover". Multi-person brands set people needed per process and per weekday (for example 2 on weekdays, 1 on Sunday); the planner staggers offs between partners, and people in one brand can have different fixed offs.

**4. What happens if the one employee who manages all of a brand's processes is unavailable?**
If there is a backup, it covers and the day shows as backup cover. If not, or the backup is also away or at their workload limit, each process becomes a coverage gap. The gap lists every assigned person and why they are unavailable, and offers up to three free people (same pod first, excluding half-day and shift-clashing people). The manager assigns one, and the roster rechecks. If nobody is free, the gap stays and publishing stays blocked.

**5. How do you deal with conflicting requirements or insufficient staffing?**
Rules are split into mandatory (coverage, one off per week, max 6 days in a row, workload limit, shift clash, fixed weekly off) and preferences (preferred off day). The roster is never made to look valid: a conflict is shown as a gap or warning with a reason, and Publish is disabled until mandatory issues are fixed. Preference misses are listed separately and do not block. "Explain with AI" gives a short plain-language explanation and suggestion.

**6. What is automated and what stays under human control?**
Automated: weekly-off planning, coverage checking, conflict detection, cover suggestions, notifications. Human: approving leaves, assigning cover (or the "Assign suggested cover" action, which the manager triggers), manual day edits, and publishing. The system suggests and checks; it never silently changes a published roster. If the roster changes after publishing, a notification tells the manager to publish again.

**7. What would change if the team and brand count doubled?**
The checker is cheap (people x days x processes), so it scales. The planner is a greedy heuristic and its quality would drop when many people depend on the same few backups. I would move planning to a constraint solver (for example OR-Tools CP-SAT) so weekly offs, backups and fairness are optimised together, store data in proper tables instead of one JSON record, add authentication and per-pod permissions, and generate in a background job.

**8. What would you build with one more week?**
An approval flow (pod lead reviews, manager publishes), comparison of alternative roster plans (balanced vs preference-first vs coverage-first), a fairness view of weekly offs per person, real shift times with overlap checks, emailed notifications, Excel export, and automated tests for the planner.

## Assumptions and limitations

- A week runs Monday to Sunday and belongs to the month its Sunday falls in. Days before the first Monday are treated as a partial week.
- Shifts are labels (Morning, Evening, Night), not clock times. One person cannot work two different shifts in one day.
- Availability comes from leaves, half-days and comp-offs and a fixed weekly off; there is no separate "unavailable weekdays" setting.
- The planner is a rule-based heuristic with a repair pass, not an optimal solver. On the sample data it produces no gaps without leaves; it can still leave a gap that a smarter search might avoid.
- No login: the database uses an open anon policy and one shared record. Fine for a demo, not for production.
- Notifications are in-app only. Publish is a simple lock, not a multi-step approval.
- Not included: comparison of alternative plans, approval workflow, Excel/Google Sheets export, automatic re-planning of weekly offs after a leave (gaps update instantly; weekly offs re-plan with "Build Roster").