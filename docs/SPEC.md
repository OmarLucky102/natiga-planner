# Life Manager: how it works

A personal planner for one person, replacing their Notion setup. In use from 1 January 2027.
Full system, easy to use. Arabic first (right to left), English second.

Sources of truth: `packages/contract/src/routes.ts` (HTTP API), `apps/api/src/db/schema.ts` (database), this file (rules).
`docs/openapi.json` is generated from the contract.

## Phase 1 (this build)
Priorities, repeating tasks and the load of a day came after the first version. Sign-in, areas, projects, courses, tasks with start and finish, week planning, year dots, day details, "needs your attention".
Money (rule 19) and the paper of a week with its review (rule 23) came after. Later phases, not to be built or hinted at in the UI: yearly goals, habits, morning notification.

## Stack
npm workspaces. `packages/contract` (zod, compiled by tsc), `apps/api` (NestJS 12, ESM, Drizzle, libSQL), `apps/web` (React 19, Vite, React Router, TanStack Query, Tailwind 4, i18next).
Local database: a SQLite file. Hosted: Turso, by changing `DATABASE_URL`. Deployed as two Vercel Services on one domain (`vercel.json`), `/api/*` to the API. Before a deploy that changes the schema, run `npm run db:migrate` with the hosted `DATABASE_URL` and `DATABASE_AUTH_TOKEN` set in the shell.

## Domain rules
1. **Days** belong to the user's current time zone (`users.time_zone`). Instants are stored as UTC milliseconds. A day is `[dayStart(D), dayStart(D+1))`, 23 to 25 hours long. A session across midnight counts on both days, split at local midnight, and only where it overlaps by more than zero. API and web use only the helpers in `packages/contract/src/dates.ts` (`dayStart`, `zonedInstant`, `localDate`, `localTime`); never `new Date('…T09:00')` and never 86400 seconds. Changing the time zone can move past sessions to a neighbouring day; Settings says so.
2. **One running task.** Starting a task closes the running session of any other task in the same transaction. Starting the task that already runs changes nothing. Starting a finished task clears `completed_at`.
3. **Stop** closes the session; if the task is not running, nothing changes. **Complete** works from any state: it closes a running session and sets `completed_at`; completing twice keeps the first time. **Reopen** clears `completed_at`. The finish time of a finished task can be corrected with `updateTask.completedAt`; a future time, or a task that is not finished, is `VALIDATION` on `completedAt`.
4. **Changing `planned_date`** (updateTask, moveTasks), from `old` to `new`, for an open task:
   - Same value: nothing.
   - **Undo**: `new` equals the `from_date` of a postponement of this task that was created today. Delete that row and this task's rows with a later `from_date`, write nothing. This is the only way to set a past date.
   - `new` is otherwise earlier than today: `VALIDATION` on `plannedDate` (or `toDate`). Creating a task on a past day is refused the same way.
   - **Postponed**: `old` is today or earlier, and `new` is null or later than `old`. Write a `task_postponements` row. (One row per task and `from_date`; on conflict update `to_date` and `created_at`.)
   - Anything else is planning, not postponing: write nothing.
   - `moveTasks` with `undo: true` follows the same rules but writes no row. The Undo in a toast sends it, except for tasks whose move had itself deleted a row: a plain move back writes that row again.
   Finished tasks may be re-dated freely without a row. `moveTasks` ignores finished tasks.
5. **Planned for day D** (counts, day state, `untouched`; not the lists on Today and Week) = distinct tasks whose `planned_date` is D or that have a postponement from D, leaving out tasks finished before D began. For a week: distinct tasks planned for any of its days, leaving out tasks finished before the week began.
6. **Finished on day D** = `completed_at` falls on D.
7. **Day state**: see `zDayState`. `missed` = a past day with at least one planned task (rule 5), no session and no finished task.
8. **Shade** = `dayLevel()` in the contract: 1 up to an hour or finished without a timer, 2 from 1h, 3 from 2h, 4 from 4h.
9. **Streak** = consecutive `active` days, across 1 January. `currentStreak` counts back from today, or from yesterday if today is `open`. `longestStreak` is the longest run that ends on a day of the requested year, counting its days before 1 January. In the current year it is never less than `currentStreak`.
10. **Attention**, in this order, at most 5 items: a session running over 4 hours; the salary, in the 7 days from payday while none is written down for the month (never for someone who has written none before); active non-inbox projects due within 7 days, today or before today, earliest first, also without open tasks, but not before their `start_date`; open tasks postponed 3 times or more (most first); last full week if fewer than half of its planned tasks were finished (needs at least 3 planned, and leaves out unfinished tasks of projects that are not active); active non-inbox projects that have open tasks and were idle for 10 days or more, longest first, unless their due date is already named. Idle days count from the latest of last activity, creation day and `start_date`; a project that starts in the future is never idle. Tasks and projects that are paused or done are left out, except that a long running session is always reported.
    Last of all, and only one: the category nearest to its monthly limit or furthest past it, from 80% on.
11. **Sessions** never overlap (touching ends are fine): `ENTRY_OVERLAP`. They never start or end in the future: `ENTRY_IN_FUTURE`. The running session occupies everything from its start.
12. **New account** creates in one transaction, in the account's language, the areas «شخصي» / Personal (slate), «شغل» / Work (blue), «تعلّم» / Learning (violet), «صحة» / Health (teal), with sort order 0 to 3, and in the first one the inbox project «متفرقات» / Miscellaneous (`is_inbox`). The inbox can be renamed or moved to another area, but not deleted or given another status: `INBOX_PROTECTED`. `listProjects` returns it like any other and `projectCount` counts it. New tasks without a project go there.
13. **Courses**: lessons are tasks titled by number, Arabic «الدرس 1», English "Lesson 1", by the user's language when they are added. Adding more continues from the highest N among the course's tasks titled exactly `الدرس N` or `Lesson N`, or from 0. A course holds at most `MAX_COURSE_TASKS`; past that is `VALIDATION` on `count`. A task's `position` is the highest in its project plus 1, also when it moves to another project.
14. **Pausing or finishing a project**, in the same transaction: closes its running session, and sets `planned_date` to null on its open tasks planned for today or later, without postponement rows. Earlier days keep their plan. Its open tasks leave the late list and attention. The UI says this before doing it when such tasks exist. `completed_at` is set when the status becomes `done` and cleared when it leaves it.
15. Deleting a project deletes its tasks and sessions, so it changes past days. The UI says so before doing it.

16. **Priority** is `high`, `normal` (the default) or `low`. **The order of a day**, on Today and in the week: tasks someone dragged into place (`day_order`) keep that order; before them come `high` tasks without a place, after them `normal` and then `low` ones, each group by project and position. `orderTasks` takes open tasks of one day. A task loses its place when its day or its priority changes.
17. **Repeating tasks**: a rule is a set of weekdays or a day of the month (a shorter month uses its last day). It belongs to the one occurrence still to be done, so there is never more than one open, and nothing piles up as missed.
    - Setting a rule moves the task to the rule's first day from today on, unless it is on a day of the rule already. Only a task that was late counts as postponed by it. Lessons of courses do not repeat; `VALIDATION` on `repeat`, or on `projectId` for a move into a course.
    - **Finishing** creates the next one (same title, project, note, link, time, estimate, priority) and hands the rule on. Its day is the first of the rule after today, after the planned day and after the day this one stood for (`task_repeats.date`), so no day comes twice.
    - **Reopening** takes the next one back if nothing was done to it. Otherwise that one keeps the rule.
    - **Skipping** moves the task to the next day of the rule, by rule 4.
    - Deleting the open occurrence ends the repeating. A paused project keeps the rule; when it is active again the task gets its next day.
    - `week.days[].expected` names the later days on which it will come again. Nothing is stored for them.
18. **Day load** = what is left of the estimates (estimate minus time worked) of the open tasks of a day, plus the expected ones, plus, today, the time already worked. More than `users.day_minutes` (default 5 hours, null for no limit) is said on Today and in the week, as is how many tasks have no estimate. It never blocks anything.

19. **Money** is counted in months that run from `users.pay_day` (26 at first; the last day in shorter months) to the day before the next. Amounts are whole hundredths of a pound. An entry is salary, other income, an expense, a saving or an investment; only the last two can be below zero, for money taken back out. **Left** = everything that came in minus spent, saved and invested, over all time until the end of the month shown, so what remains is carried into the next month by itself. An expense can have a category, and a category a monthly limit, which only warns. Nothing summed is stored. Changing the payday regroups the past.
20. **Labels** have a name, a color and an icon, and any number can be on a task, project or course. That something is a task, project or course is shown as a label too, but it is read from its kind and never stored. A repeating task passes its labels on. Deleting a label takes it off everything. There are three priorities and no more: anything else someone wants to mark is a label.
21. **Search** looks in the titles and notes of tasks and in the names and notes of projects and courses, not in Money. Something is found when every word is somewhere in it, also as a part of a word and in any order. Ways of writing the same letter count as one, on both sides: أ إ آ ا, ى ئ ي, ؤ و, ة ه, Arabic and Western digits, A and a; vowel marks and the stretching line count as nothing (`search-text.ts`, once for the database and once for what is typed). Open tasks come before finished ones, found by title before found by note, then the newest. At most `MAX_FOUND_TASKS`, and the screen says when there are more. When the title does not have all the words, the part of the note that does is shown.
22. **Suggestions** on Today are open tasks without a day, at most 3, in this order: worked on before and not finished; high priority; the first open task of a project or course where something was done in the last 10 days and no open task has a day. One from each project, any from the inbox. Only active projects that have begun, nothing worked on today, and nothing that attention already names. Together they fit in what is left of `users.day_minutes` and of the day itself, after the work done and the estimates of today's open tasks; a task without an estimate counts as half an hour. None while there are late tasks. Nothing is stored.
23. **The paper of a week** is the same week as a paper planner. Its tasks are the week's own tasks, not copies.
    - A task with a `planned_time` is an **appointment**. The time stays when the day changes and says nothing about being late.
    - **Score of a day** = its planned tasks (rule 5) that were finished by its end, out of all of them, and beside it the tasks finished that day without being planned for it (`extra`). None for a day to come or with neither. The score of the week adds up its days, so a task that was postponed counts on both. The percentage lets extra tasks make up for missed ones, up to 100. Grades (`features/sheet/scores.ts`): A+ 100, A from 85, B from 70, C from 50, D. A day gets one when it is over or nothing is left in it, a week when it is over. Neither score nor grade is stored.
    - **Goals** of a week have 1 to 12 steps to fill. A goal can be a limit («10 hours at most»); then one more step says that it was passed. At most 30 in a week. A new week starts without goals and offers those of the week before, with nothing done.
    - **Water** (8 glasses) and a note belong to a day; gratitude, the good, the bad and the lessons to a week. The next week shows the lessons.
    - **Copying** (`copyTask`): a task dragged to another day of the paper stays as it is, and a new open one appears there with its title, project, note, link, time, estimate, priority and labels, and without its sessions, postponements, finish or repeating. Any task can be copied, also a finished or past one, but not onto a past day. A copied lesson is one more lesson of its course. Undo deletes the copy.
    - What belongs to a week is stored under the day it began on. When the first day of the week is changed, a week shows what was written for any week that began inside it.

## API rules
- Prefix `/api`. JSON only. Errors are always `zApiError`. Unknown ids and other users' ids are both `404 NOT_FOUND`.
- Every handler is bound with `@Route(name)` and takes `@Input() input: InputOf<name>` and `@CurrentAuth() auth: Auth` from `core/http.ts`. Every query filters by `user_id` in SQL.
- PATCH validates the merged row (stored values plus the patch): a session's end not after its start is `VALIDATION` on `endedAt`; a project's start after its due date is `VALIDATION` on `dueDate`.
- Constructor injection always uses an explicit `@Inject(Token)`; the build must not depend on emitted decorator metadata.
- Every change goes through `Database.write(tx => …)`, which runs transactions one at a time. It must not be nested: a method that can be part of a larger change takes `tx` as its first argument and never calls `write`. Inside `write` use only `tx`. An error thrown inside rolls everything back, including what should have been kept (counters, ended sessions): return the outcome and throw after.
- Reads and writes both use a fixed number of statements, whatever the number of rows: hosted, each one is a network round trip and a transaction has 5 seconds. One multi-row insert for lessons, one `update … where id in (…)` for moves.
- Broken constraints are recognised only with `violates()` from `core/errors.ts`.
- The web's live timers use `serverNow()` from `lib/api.ts`, never below zero.

## Sign-in
- One account. Registration is refused once any user exists, decided inside the write transaction. If `SETUP_CODE` is set, registration needs it (constant-time compare). In production it is required, so nobody can claim a fresh deployment first.
- Passwords: `node:crypto` async `scrypt`, N=2^17, r=8, p=1, `maxmem: 256 * 1024 * 1024` (the default rejects these), random 16-byte salt, parameters stored in the hash string, constant-time compare. Hash before opening `write`. Unknown email does the same work as a wrong password.
- Access token: JWT HS256, 15 minutes, claims `sub` and `sid`, cookie `lm_access`, path `/api`. Pin the algorithm when verifying. After verifying, the guard loads the `auth_sessions` row by `sid` and `sub`, not expired, joined to `users`, in one query, and answers 401 if there is none. That row fills `request.auth`.
- Refresh cookie `lm_refresh`, path `/api/auth`, value `<session id>.<secret>`, 60 days sliding. The first secret is 32 random bytes; each next one is `HMAC-SHA256(JWT_SECRET, "refresh:" + old secret)`, so the server can compute it again. Only SHA-256 hashes are stored. Look the session up by id inside `write`:
  - secret matches `token_hash`: rotate;
  - secret matches `previous_token_hash` and it was rotated at most 60 seconds ago: change nothing, send the current refresh cookie again and a new access cookie;
  - anything else on an existing session: someone holds an old copy. Delete the session, answer 401.
- Both cookies: HttpOnly, SameSite=Strict, Secure in production.
- Any non-GET request with an `Origin` header whose host is not the request's own host, and that is not in `ALLOWED_ORIGINS`, is `403 FORBIDDEN_ORIGIN`.
- Attempts: 10 per 15 minutes, then `429 RATE_LIMITED` without hashing. Count first, in its own `write` that never throws, then hash, then delete the key on success. Keys `login:<address>`, `setup:<address>`, `password:<user id>`; the address is `req.ip`, IPv6 cut to its /64. The same write deletes windows older than a day.
- Changing the password ends every other session.

## Screens
| Path | Screen |
|---|---|
| `/welcome` | First run: create the account. Also the sign-in page when one exists (`/login`) |
| `/` | Today |
| `/week/:date?` | Week |
| `/week/:date?/sheet` | The same week as a paper to fill in |
| `/year/:year?` with `?day=` | Year grid, with the chosen day's details |
| `/projects` | Projects and courses |
| `/projects/:id` | One project or course |
| `/labels/:id` | Everything that has the label itself: projects and courses, open tasks, finished tasks folded. Pressing a label anywhere opens it |
| `/tasks/:id` | One task |
| `/money/:date?` | The money month that contains the day |
| `/search` with `?q=` | Tasks, projects and courses by words in them. Opened with the magnifier beside Settings |
| `/settings` | Name, language, time zone, first day of the week, time available in a day, password, areas, labels, sign out |

- **Today**: the calendar leaf; what is running now with a live timer, Pause and Finish (the running task appears only here, not again in the list); one-line add; today's tasks; late tasks with "move all to today"; needs attention; suggestions, each with why and one press to plan it for today.
- **A task row**, everywhere: a check that finishes the task from any state (pressed again it reopens it), the title linking to the task, its project linking to the project, and one main button: Start, or Pause while running. A bill already paid is one press, not Start then Finish. Moving and finishing offer an undo in the toast.
- **Priority** is written on every open row in its color; pressing it opens the three, each in its color. Today's tasks can be dragged into another order, also with the keyboard.
- **One-line add**: a title and Enter is enough and plans it for the day being viewed (today by default; past days have no add line and take no drops). Project, day, priority and estimate are optional chips beside it; the last two start again with each task. Focus stays in the field for the next one.
- **Week**: seven days. Drag a task between days, and the same move through a menu for keyboard and touch. Unplanned tasks at the side, always for one chosen project (the inbox first), so lessons can be spread over the week.
- **The paper of a week**, one press from the week: the result on top; a card for each day with what must be done, the appointments, free lines and eight drops of water; an eighth card for exercise, self care and gratitude; then the challenges and the review. The next empty line of a day adds a task with Enter; past days have none, and days to come take no water. Drops and circles fill up to the one pressed, and pressing the last full one empties it. Text saves on its own. A task that is dragged is torn off as a piece of paper with rough edges, marked as a copy, and leaves a hole of the same shape until it is put down. (On the week itself dragging moves; here it only copies.)
- **Year**: the grid with filters (all, projects, courses, one project). Missed days are outlined, not filled, so they differ by shape and not only by color. From 640px: the 53-column grid. Below that, days would be 6px wide: a small picture of the whole year (pressing it chooses the month), and under it one month as a calendar with 44px days and previous and next, opened on the current month. Either grid is one tab stop: arrow keys move by day and week, Enter opens the day. Pressing a day opens its details: total time, finished count, then groups by project or course; every project, course and task name links to its page; unfinished work is marked differently from finished work; planned but untouched tasks are listed last with where they are now. The chosen day is in the URL.
- **Project or course**: progress, time, its own year grid, its tasks. Add a task or lessons.
- **Task**: title, project, day, time of an appointment, estimate, note, link; finish time, correctable; its sessions with add, correct and delete ("I forgot to stop"); its postponements.

## Design direction: a page of an exercise book, with the wall calendar on it
The Egyptian tear-off wall calendar is called «نتيجة», which also means "result". That is this product: a calendar whose days become results. The app is named **نتيجة** (Natiga in English); the name lives only in the i18n files and the page title.

- **Signature**: on Today, the calendar leaf: a green binding strip, the weekday, a very large day number, the month and year, and which day of the year it is. This is the only loud element in the app. Everything else is quiet.
- **Logo**: a calendar leaf torn in two by a check mark, green above and ink below. Files in `docs/brand`; the app draws it in `ui/Logo.tsx` and `public/icon.svg`.
- **Two inks**: like the printed leaf, green means done and red means missed or late. Neither is ever decoration. Priorities have their own colors, always with a shape and a name: orange filled flag, blue flag, grey arrow. Bars in Money use the blue, and the orange past a limit, as does a passed limit among the goals. Water is the area blue. A torn piece is cream paper with dark ink in both themes. Links and controls use the pen, not green. Area colors appear as a small mark next to a project name, and as the border and tint of labels, whose words stay in ink.
- **Color tokens**: `apps/web/src/styles.css` is the source. The page is near-white with faint blue rules (`rule`) and one pink margin line (`margin`) on the side where writing starts. Words are dark blue (`ink`). `pen`, a ballpoint blue, is for what can be pressed or is chosen, and for page titles. `marker`, a pale highlighter yellow, lies only over what is happening now: the running task and today in the week. Year shades mix green into sheet at 45, 62, 80 and 100 percent. Rest days are `sunk` with a `line` border, future days have only the `line` border, today has an ink border, missed days have a 2px red border and no fill. Field borders use `line-strong`.
- **Type**: Playpen Sans Arabic, handwriting, for page titles, and on the paper of a week for the marks and for what the person writes there. Markazi Text for the leaf and the name beside the logo. Vazirmatn for everything else, also big numbers. Digits are Western (0-9) in both languages, tabular where they line up or tick.
- **Layout**: white cards with 12px corners and a thin line, no shadow (only the torn piece in the hand has one), one for each part of a screen (`Sheet` makes every child a card). Rows inside a card are separated by dashed lines. Controls have 8px corners. One filled blue button for the main action of a place; the action repeated on every row is outlined in blue. The open place in the menu has a pen stroke under it.
- **Motion**: only as an answer to an action, 150 to 200 ms. Finishing a task draws its check mark. `prefers-reduced-motion` turns all of it off.
- **Writing**: plain Egyptian-leaning Arabic, as a person speaks: «ابدأ»، «وقّف»، «خلصت»، «اتأجلت 4 مرات». Buttons say what happens. Empty states say what to do next. Errors say what went wrong and how to fix it. No emoji. English is equally plain.
- **On the phone** it can be installed from the browser (`manifest.webmanifest`) and then opens on its own, without the browser's bars. It still needs the network. The color of the phone's bar follows the theme.
- **Sound**: five short sounds, each the answer to an action or a moment: a piece torn off the paper and stuck on another day, a page turned to another week, a task finished, and a clock that ticks faster and faster and rings when the running task has run for an hour without a pause (once, with a notice, on every screen, while the app is open). They are worked out in code (`lib/soundShapes.ts`), so there are no files. Nothing is told by sound alone. One switch in Settings, also on the paper of the week, turns them all off on this device.
- **Quality floor**: phone (360px) to desktop, logical CSS properties only (`ms-`, `pe-`, `text-start`), visible focus, 44px touch targets on phones, WCAG AA contrast in both themes, usable by keyboard alone.
