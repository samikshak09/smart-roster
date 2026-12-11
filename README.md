<div align="center">

# 🗓️ Smart Roster

**Plan monthly rosters for a multi-brand operations team, and see problems before they happen.**

🔗 **Live app:** https://smart-roster-taupe.vercel.app/

**Tech:** React (Vite) · Supabase · Vercel · Gemini

*Built for the Datastraw tech internship assessment: "Smart Roster Management System"*

</div>

---

## ✨ What it does

Every brand needs a minimum number of people on certain days. Smart Roster builds the monthly roster, shows who is working, off or on leave, and warns you in plain words when a brand would be left without cover.

| | Feature | How it works |
|---|---|---|
| 👥 | **Team setup** | 32 people, 4 pods with leads, 25 brands (20 single-person), 4 kinds of work. Add, edit and remove everything without touching code. |
| 📅 | **Client rules** | Three brand calendars (365 days, holidays off, Sundays and holidays off), people needed per weekday, fixed weekly off per person, shifts. |
| 🧮 | **Monthly roster** | One weekly off per full week, max 6 working days in a row, leaves, half-days, comp-offs and public holidays respected. |
| 🚦 | **Conflict detection** | Coverage gaps with reasons, rule warnings, overload, shift clashes. Mandatory rules block publishing; preferences only get listed. |
| 🔎 | **Five views** | Everyone, by pod, by brand, by process, by person. Click any day to edit it; the roster re-checks instantly. |
| 🔁 | **Handling change** | Add a leave and the gap appears at once, with who is unavailable and who can cover (same pod first). |
| 🔔 | **Notifications** | In-app log, including "published roster changed". |
| 📤 | **Export + AI** | CSV export, and "Explain with AI" for conflicts. |

**Optional features included:** preference-based weekly offs, fair rotation of offs, backup recommendations, notifications, CSV export, AI-assisted explanations, adding brands, pods and processes dynamically.

---

## 🚀 Run it locally

```bash
npm install
npm run dev
```

Open http://localhost:5173

Copy `.env.example` to `.env.local` and fill in:

```
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
GEMINI_API_KEY=
```

<details>
<summary><b>Setting up Supabase and Gemini</b></summary>

- **Supabase** stores the state. Create a table `app_state` with columns `id` (int8, primary key) and `state` (jsonb), add a row with `id = 1`, and enable a read/write policy for the anon role. Without Supabase the app still works and saves in the browser only (an "Offline" banner is shown).
- **Gemini** powers "Explain with AI". The key is only used by the serverless function `api/explain.js`, so it works on Vercel, not on plain `npm run dev`. Without a key the button shows a plain fallback text.
- **Deploy:** import the repo in Vercel (Vite preset) and add the three variables.

</details>

<details>
<summary><b>Project layout</b></summary>

```
src/data/sampleData.js       sample team, brands, rules, leaves
src/logic/generateRoster.js  planner and coverage checker
src/shared.jsx               analysis shared by every screen
src/App.jsx                  layout, notifications, saving
src/Roster.jsx               schedule screen
src/Manage.jsx               setup tables
src/db.js                    Supabase load and save
api/explain.js               AI explanation endpoint
```

</details>

---

## 🧠 Tell us how you think

<details>
<summary><b>1. How did you model the data?</b></summary>

Plain records: employees, pods (with a lead), brands (in a pod), processes (calendar, shift, people needed per weekday), assignments (person to process, primary or backup), leaves, holidays and approved covers. The brand calendar sits on the process, separate from employee schedules. Only each person's weekly offs are saved; coverage and gaps are recomputed every time, so they never go stale.

</details>

<details>
<summary><b>2. How does generation and constraint checking work?</b></summary>

The planner gives each person one weekly off per full week, choosing the day that least hurts coverage (respecting fixed and preferred days and the 6-day limit), then a repair pass fixes gaps. A coverage checker walks every day: primaries, then backups, then approved covers, and records a gap with reasons if a process is short. The same checker validates manual edits.

</details>

<details>
<summary><b>3. Single-person versus multi-person brands?</b></summary>

Single-person brands get a backup in the same pod, and the planner avoids offs the backup cannot cover. Multi-person brands set people needed per process and weekday, and offs are staggered between partners.

</details>

<details>
<summary><b>4. The only person for a brand is unavailable?</b></summary>

The backup covers and the day is marked "backup cover". If nobody can, it becomes a gap that names who is unavailable and why, and suggests up to three free people (same pod first). Publishing stays blocked until it is fixed.

</details>

<details>
<summary><b>5. Conflicting requirements or insufficient staffing?</b></summary>

Rules are mandatory (coverage, weekly off, 6-day limit, workload, shifts, fixed off) or preferences. Conflicts are shown with reasons, never hidden. Mandatory ones block Publish; preference misses are only listed.

</details>

<details>
<summary><b>6. Automated versus human control?</b></summary>

Automated: planning, checking, conflict detection, cover suggestions, notifications. Human: leave approval, assigning cover, manual edits and publishing. Nothing changes a published roster silently.

</details>

<details>
<summary><b>7. If the team and brand count doubled?</b></summary>

The checker scales fine. I would replace the greedy planner with a constraint solver (OR-Tools), use proper database tables instead of one JSON record, add login and permissions, and run generation as a background job.

</details>

<details>
<summary><b>8. One more week?</b></summary>

Approval flow for pod leads, comparison of alternative plans, a fairness view of weekly offs, real shift times, email notifications, Excel export and automated tests.

</details>

---

## 📝 Assumptions and limitations

- A week runs Monday to Sunday and belongs to the month its Sunday falls in. Days before the first Monday form a partial week.
- Shifts are labels (Morning, Evening, Night), not clock times. One person cannot work two different shifts in one day.
- Availability comes from leaves, half-days, comp-offs and a fixed weekly off. There is no separate "unavailable weekdays" setting.
- The planner is a rule-based heuristic with a repair pass, not an optimal solver. A smarter search might avoid a gap it leaves.
- No login: the database uses an open anon policy and one shared record. Fine for a demo, not for production.
- Publish is a simple lock, not a multi-step approval. Notifications are in-app only.
- Not included: comparison of alternative plans, approval workflow, Excel or Google Sheets export, automatic re-planning of weekly offs after a leave (gaps update instantly; weekly offs re-plan with **Build Roster**).

---

<div align="center">

Built with AI-assisted development (Claude). Requirements, logic review and testing by **Samiksha Khandagale**.

</div>