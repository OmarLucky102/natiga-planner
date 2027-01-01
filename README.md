<div align="center">

<img src="apps/web/public/icon-192.png" width="88" alt="">

# Natiga · نتيجة

**A personal planner that shows you what your days became.**

Plan the week, time your work, and see the whole year in one picture. In Arabic and English, for one person, on your own server.

[![CI](https://github.com/OmarLucky102/natiga-planner/actions/workflows/ci.yml/badge.svg)](https://github.com/OmarLucky102/natiga-planner/actions/workflows/ci.yml)

<img src="docs/images/today.png" alt="Today: a calendar leaf, the running task with its timer, and the tasks of the day">

</div>

«نتيجة» is the tear-off calendar on the wall. It also means *result*.

## What it does

- **Today**: start, pause and finish tasks, and see whether the day is too full.
- **Week**: drag tasks between days, or open the same week as a paper planner with goals, grades and a review.
- **Year**: a dot for every day. Green is time worked, red is a plan where nothing was done.
- **Brain**: write ideas, type `[[` to link them to tasks, projects and each other, and explore the map.
- **Projects and courses**: lessons, due dates, labels, priorities and repeating tasks.
- **Money**: one month from payday to payday, and what is left of it.
- **Notifications**: appointments, a morning summary and forgotten timers, also while the app is closed.

### The year

<img src="docs/images/year.png" alt="The year 2026 as a grid of days, darker green for more hours">

### The brain

<img src="docs/images/brain.png" alt="A map of projects, tasks and ideas as linked dots, in dark mode">

### On paper, and on the phone

<table>
<tr>
<td width="74%"><img src="docs/images/paper.png" alt="A finished week as a paper planner, with a grade for every day"></td>
<td width="26%"><img src="docs/images/phone.png" alt="Today on a phone, in Arabic"></td>
</tr>
</table>

<sub>The data in these pictures is made up.</sub>

## Run it

Needs Node 22.12 or newer.

```bash
npm install
npm run setup
npm run dev
```

Open http://localhost:5173 and create your account. The first account is the only one: registration closes after it.

## How it is built

| | |
|---|---|
| **Web** | React 19, Vite, Tailwind CSS 4, TanStack Query |
| **API** | NestJS 12, Drizzle, JWT in cookies |
| **Database** | SQLite on your machine, Turso online |
| **Contract** | Zod schemas shared by the web app, the API and the tests |

```
apps/web            the app
apps/api            the server; tables in src/db/schema.ts
packages/contract   every API route, with its request and response
docs/SPEC.md        the rules and the design direction
```

Status, totals, streaks and missed days are computed and never stored, so no two numbers can disagree.

<details>
<summary><b>All commands</b></summary>

| Command | Does |
|---|---|
| `npm run dev` | API on 3001 and web on 5173, both reload on change |
| `npm test` | All tests |
| `npm run typecheck` | Types in every package |
| `npm run build` | Production build |
| `npm run db:generate` | Write a migration after editing `schema.ts` |
| `npm run db:migrate` | Apply migrations to `DATABASE_URL` |
| `npm run backup` | Copy the local database to `apps/api/data/backups` |
| `npm run openapi` | Rewrite `docs/openapi.json` from the contract |

</details>

<details>
<summary><b>Put it online with Vercel and Turso</b></summary>

1. Create a Turso database and copy its URL and token.
2. Create the tables, from this folder in PowerShell:

   ```powershell
   $env:DATABASE_URL='libsql://…'; $env:DATABASE_AUTH_TOKEN='…'; npm run db:migrate; Remove-Item Env:DATABASE_URL, Env:DATABASE_AUTH_TOKEN
   ```

   The end of that line matters: with those two still set, `npm run dev` in the same window would open the online data.
3. Import the project in Vercel. `vercel.json` already describes the two services (Vercel Services is in beta).
4. Set these variables, but not `NODE_ENV` or `ALLOWED_ORIGINS`:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL`, `DATABASE_AUTH_TOKEN` | From Turso |
   | `JWT_SECRET` | 32 or more random characters |
   | `SETUP_CODE` | 12 or more characters, asked for when you create your account |
   | `CRON_SECRET` | 16 or more random characters, for notifications |

5. Choose the function region nearest to the database.

When an update brings new migrations, run step 2 again **before** you push.

**On your phone**, open the online address. iPhone: Safari, Share, Add to Home Screen. Android: Chrome, the menu, Install app. Then turn on notifications in Settings.

</details>

<details>
<summary><b>Back up and restore the local database</b></summary>

`npm run backup` writes a complete copy, also while the app is running. Keep copies on another disk.
Do not copy `life.db` by hand: the newest changes are in `life.db-wal` beside it.

To restore: stop the app, delete `life.db`, `life.db-wal` and `life.db-shm` in `apps/api/data`, put the copy there as `life.db`, and run `npm run db:migrate`.

Turso keeps its own backups of the online database.

</details>
