# Status lifecycle

The rules `sdd task status` and `sdd doc status` apply. Skills call those
commands; this page says what they enforce.

| File | Status | Set by |
|---|---|---|
| `spec.md` | `draft` → `clarified` → `planned` → `in-progress` → `done` | `/sdd:spec` → `/sdd:clarify` → `/sdd:plan` → `/sdd:implement` (first task) → `/sdd:review` (last task `done`) |
| `plan.md` | `draft` → `tasks-ready` → `in-progress` → `done` | `/sdd:plan` → `/sdd:tasks` → `/sdd:implement` (first task) → `/sdd:review` (last task `done`) |
| task in `tasks.md` | `draft` → `in-progress` → `review` → `done` | `/sdd:tasks` → `/sdd:implement` (hand-over, then code, tests and checks pass) → `/sdd:review` (READY) |

- Only forward, never over a later status. Two moves go back (`sdd task status --reopen`):
  `/sdd:review` sets a task with unmet acceptance criteria or a blocker left to fix to `in-progress`, and a `/sdd:tasks` re-run
  sets a started task to `draft` when the change touches its scope.
- An open task with `branch:` or `pr:` (written by an older version) stops `/sdd:implement` and
  `/sdd:review`; setting it to `review` removes both lines.
- Only the orchestrating session edits `tasks.md`. The documentation is committed by `/sdd:tasks`
  (`sdd git commit-docs`), the statuses by `/sdd:review`, never per task.
