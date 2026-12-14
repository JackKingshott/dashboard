# ⚡ Scale Storm

The daily HQ for Scale Storm: CRM, outreach, business and personal finance, and goals. Built so the daily check-in takes 5 minutes.

**→ To get it live, follow [SETUP.md](SETUP.md).**

## What's inside

| | |
|---|---|
| **Today** | Greeting, check-in streak, MRR, cash collected, profit, pipeline, follow-ups due, tasks, upcoming calls, goals |
| **Daily check-in** | Guided flow: habits → outreach counts → money in and out → follow-ups → tasks → done. Builds a streak. |
| **Pipeline** | Drag-and-drop board (Lead → Call → Proposal → Won/Lost), follow-up dates, activity log, one click from Won to client |
| **Clients** | Retainer, project and hourly billing, MRR, health, renewal warnings, deliverables, notes and call log, payments received |
| **Outreach** | Per-channel daily counters (email, LinkedIn, calls/Loom), reply and call rates, funnel, 90-day trends |
| **Finance** | Business and personal: quick add, Starling CSV import or API sync, auto-categorising rules, 12-month charts, cash by client, UK tax set-aside estimate, budgets, subscriptions, savings goals, net worth |
| **Goals & habits** | Targets that track themselves (MRR, cash, outreach…), plus habits such as wake-up time with streaks and a 28-day grid |
| **Tasks / Meetings** | One task list for to-dos and client deliverables; meetings linked to leads and clients, plus Google Calendar |

Press **N** anywhere to quick-add money, a lead, a task or a meeting. Press **C** to jump to the check-in.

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
