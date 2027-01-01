# نتيجة · Life Manager

A personal planner: tasks with a start and a finish, a week to plan, and a year of dots that shows progress and missed days.
React, NestJS, SQLite. Arabic and English.

## Run it on your machine

Needs Node 22.12 or newer.

```
npm install
npm run setup
npm run dev
```

Open http://localhost:5173 and create your account. The first account is the only one: registration closes after it.
Only your own computer can open it: the server does not answer other devices on the network.

### Put it on your phone

Open the online address on the phone. iPhone: Safari, Share, Add to Home Screen. Android: Chrome, the menu, Install app.

### Back up and restore

`npm run backup` writes a complete copy to `apps/api/data/backups`, also while the app is running. Keep copies on another disk.
Do not copy `life.db` by hand: the newest changes are in `life.db-wal` beside it.

To restore: stop the app, delete `life.db`, `life.db-wal` and `life.db-shm` in `apps/api/data`, put the copy there as `life.db`, and run `npm run db:migrate`.

## Commands

| Command | Does |
|---|---|
| `npm run dev` | API on 3001, web on 5173, both reload on change |
| `npm test` | All tests |
| `npm run typecheck` | Types in every package |
| `npm run build` | Production build |
| `npm run db:generate` | Write a migration after editing `apps/api/src/db/schema.ts` |
| `npm run db:migrate` | Apply migrations to `DATABASE_URL` |
| `npm run backup` | Copy the local database to `apps/api/data/backups` |
| `npm run openapi` | Rewrite `docs/openapi.json` from the contract |

## Where things are

- `docs/SPEC.md`: the rules (what a missed day is, when a task counts as postponed) and the design direction
- `packages/contract`: every API route with its request and response, shared by the API, the web app and the tests
- `apps/api/src/db/schema.ts`: the tables
- `apps/api`, `apps/web`: the server and the app

## Tables

```
users ─┬─ auth_sessions
       └─ areas ── projects (project or course) ── tasks ─┬─ time_entries        one row per sitting
                                                          └─ task_postponements  one row per missed plan
```

Status, totals, streaks and missed days are computed from these and never stored, so no two numbers can disagree.
Every relation includes `user_id`, so the database refuses to link one person's data to another's.

## Put it online (Vercel and Turso)

1. Create a Turso database and copy its URL and token.
2. Create the tables, from this folder in PowerShell:
   `$env:DATABASE_URL='libsql://…'; $env:DATABASE_AUTH_TOKEN='…'; npm run db:migrate; Remove-Item Env:DATABASE_URL, Env:DATABASE_AUTH_TOKEN`
   The end of that line matters: with those two still set, `npm run dev` in the same window would open the online data.
3. Import the project in Vercel. `vercel.json` already describes the two services (Vercel Services is in beta).
4. Set `DATABASE_URL`, `DATABASE_AUTH_TOKEN`, `JWT_SECRET` (32+ random characters) and `SETUP_CODE` (12+ characters, asked for when you create your account). For notifications also `CRON_SECRET` (16+ random characters): Vercel sends it with the schedule in `vercel.json`.
   Do not set `NODE_ENV` or `ALLOWED_ORIGINS`.
5. Choose the function region nearest to the database.
