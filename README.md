# ⚡ Scale Storm

The daily HQ for Scale Storm: CRM, outreach, business and personal finance, and goals. Everything on one Home page, built so your daily update takes 5 minutes.

**→ To get it live, follow [SETUP.md](SETUP.md).**

## What's inside

| | |
|---|---|
| **Home** | Just today, split into **Business** and **Personal**. Each side is a short to-do list (follow-ups, outreach targets per channel, tasks, business money · habits, personal spending), with the very next thing marked. Rows open in place. *Close the day* keeps your streak; *Coming up* shows the next calls. Light theme by default. |
| **Menu** | Home, Planner (Tasks + Meetings), Clients, Goals, Notes. Sales (Pipeline + Outreach) and Money can be switched on in Settings → Menu. |
| **Pipeline** | Everyone who's replied, across all channels (Replied → Call booked → Proposal → Won/Lost), follow-up dates, activity log, one click from Won to client |
| **Clients** | Retainer, project and hourly billing, MRR, health, renewal warnings, deliverables, notes and call log, payments received |
| **Outreach** | A CRM per channel (Cold email, Upwork, LinkedIn): Sent → Replied → Call booked → Proposal → Won/Lost boards. Upwork proposals and LinkedIn DMs are logged one by one, with "no reply" nudges; cold email is a sent counter plus a record per reply. Reply, call and close rates per channel; Connects per win; replies by campaign, template and message type. |
| **Finance** | Business and personal: quick add, Starling CSV import or API sync, auto-categorising rules, 12-month charts, cash by client, UK tax set-aside estimate, budgets, subscriptions, savings goals, net worth |
| **Goals & habits** | Targets that track themselves (MRR, cash, outreach…), plus habits such as wake-up time with streaks and a 28-day grid |
| **Weekly routines** | Jobs you do on the same day each week, e.g. Friday: categorise every transaction in Starling for bookkeeping. They appear on Home that day, stay until ticked off, and build a weeks-in-a-row streak. Edit in Settings. |
| **Notes** | Business and personal notes in one place: search, pin (pinned notes show on Home), link to a client, autosave. Business notes are shared with your team; personal notes are only ever yours. |
| **Tasks / Meetings** | One task list for to-dos and client deliverables; meetings linked to leads and clients, plus Google Calendar |

Press **N** anywhere to quick-add money, a lead, a task or a meeting.

## Tech

Next.js 16 (App Router) · React 19 · Tailwind CSS 4 · Supabase (Postgres, auth, row-level security) · TanStack Query · Recharts.

- `supabase/schema.sql`: the whole database, with security rules (team members can never see finance or personal data)
- `lib/finance/import.ts`: Starling CSV and API parsing, duplicate detection, auto-categorising
- `lib/tax.ts`: UK sole-trader income tax and Class 4 NI estimate
- `lib/db/adapter.ts`: the same data API for Supabase (cloud) and localStorage (demo mode)

```bash
npm install && npm run dev   # demo mode at http://localhost:3000
npm test                     # unit tests
```
