# Status lifecycle

The rules `sdd task status`, `sdd doc status` and `sdd task reconcile` apply. Skills call those
commands; this page says what they enforce.

| File | Status | Set by |
|---|---|---|
| `spec.md` | `draft` → `clarified` → `planned` → `in-progress` → `done` | `/sdd:spec` → `/sdd:clarify` → `/sdd:plan` → `/sdd:implement` (first task) → `/sdd:review` (last task `done`) |
| `plan.md` | `draft` → `tasks-ready` → `in-progress` → `done` | `/sdd:plan` → `/sdd:tasks` → `/sdd:implement` (first task) → `/sdd:review` (last task `done`) |
| task in `tasks.md` | `draft` → `in-progress` → `review` → `done` | `/sdd:tasks` → `/sdd:implement` (hand-over, then the implementer reports done) → `/sdd:review` (READY) |

- Only forward, never over a later status. Two moves go back (`sdd task status --reopen`):
  `/sdd:review` sets a task with unmet acceptance criteria to `in-progress`, and a `/sdd:tasks` re-run
  sets a started task to `draft` when the change touches its scope.
- While a task runs in its own worktree (`isolation: worktree:`), its block also holds
  `branch: <spec-branch>--<EPIC>-T<n>` and, with `merge: pr`, `pr: <number or URL>`; both are removed
  when it is set to `review`.
- Only the orchestrating session edits `tasks.md`. The documentation is committed by `/sdd:tasks`
  (`sdd git commit-docs`), the statuses by `/sdd:review`, never per task.
- **Reconcile** (`sdd task reconcile --apply`, run first by `/sdd:implement` and `/sdd:review` when a
  task has `branch:` or `pr:`): a task sub-session never sets its own status; `review` means merged
  into the SDD branch. A merged PR, or a branch that is an ancestor of the SDD branch with a
  `Task:`-trailer tip, becomes `review` and its worktree and branch are removed; a closed PR is
  reported and stays `in-progress`. It checks once and never waits.
