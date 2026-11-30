# Isolated tasks: one worktree and branch per task

Read this when `sdd context implement` reports isolation `worktree`. This session orchestrates: it
stays on the SDD branch, writes no code and is the only one that edits `tasks.md`. Every task runs in
its own sub-session (or agent), worktree and branch, and commits there. `merge` (`pr` | `auto`) and
`parallel` come from `isolation`.

## Before the first task

- The tree is clean and on the SDD branch (the spec's `**Branch:**`), after the documentation commit
  (step 3 of `/sdd:implement`).
- Ask once with `AskUserQuestion`, options "Go" / "Stop"; the question says every task runs in its own
  session, worktree and branch, and:
  - `merge: auto`: "Task branches will be rebased and fast-forwarded into `<branch>` without asking."
  - `merge: pr`: "`<branch>` will be pushed and every task opens a PR into it; you merge them. This
    session waits for the merges; after each merge the next tasks come as session cards, start
    each one with a click." After "Go":
    `git push -u origin <branch>`.
- `repo: true` tasks are not isolated: run them in place on the feature branch, one at a time, as in
  `/sdd:implement` (`sdd repo prepare <project>` first).

## Launch a ready task

`ready` means every dependency is `review|done`, which here means merged into the SDD branch. Keep at
most `parallel` tasks `running`. For each task:

1. The branch is `<spec-branch>--<EPIC>-T<n>`, cut from the SDD branch, never from main or another
   task branch. Do not create it here: the launcher below creates it with its worktree.
2. Launch. **Desktop** (`mcp__ccd_session__start_session` exists; listed as deferred → load it with
   `ToolSearch` `select:mcp__ccd_session__start_session` first): every task runs in a sub-session the
   user can see, never in the Agent tool. Common fields: `context: fresh`, `use_worktree: true`,
   `source_branch` = the SDD branch, `branch_name` = the task branch, title
   `<EPIC>-T<n>: <task title>`, the brief as the prompt.
   - **This turn was started by the user or by a `<side-sessions-event>`** (the "Go" turn, a wake
     after sub-sessions ended their turn) → `initiation: user_asked` (the "Go" is the user's request).
   - **Any other turn** (the merge waiter, a task notification, another session's message), or
     `user_asked` refused → `initiation: own_initiative`: a "New task" card per ready task, which the
     user starts with one click. Desktop does not let a session start sessions on a turn an event
     started. Where `PushNotification` exists, send one: "<ids> ready: start them from their cards."
     A card refused too → report the ready tasks and name `/sdd:implement`.

   **Not Desktop:**
   - **Agent tool** with `isolation: "worktree"`, the brief as the prompt (a `skill:` flow: the agent
     calls the Skill tool). Only when `start_session` does not exist, never as a fallback for a
     refusal. Its worktree starts from the default branch; the brief's first lines fix that.
   - **`command:` flow**: `git worktree add ../<repo>-<EPIC>-T<n> -b <branch> <spec-branch>`, then
     the command there with the brief on stdin.
3. The brief is `sdd task brief <id> --worktree`: the brief of step 3 of `/sdd:implement` with the
   task-branch rules first (switch to the branch, check its base, `Task:` trailer on every commit, and
   for `merge: pr` push and open a PR into the SDD branch). Pass the SDD branch as the base to
   `actions.branch` / `actions.pr` too.
4. Once the tool result says the session or agent started: `sdd task status <id> in-progress
   --branch <branch>`. A launch that did not start leaves the task as it was; report it, so no
   `branch:` names work nobody does. A card is not a start: write `branch:` when the note "The user
   started your proposal … as session …" arrives. Name each open card's `task_id` in the turn's report
   and never propose a task twice; an expired or dismissed card is proposed again on the next wake. A
   `<side-sessions-event>` turn that finds a card still unstarted → `mcp__ccd_session__dismiss_task`,
   then start the task with `user_asked`.

## When a task reports back

Check the branch, not the report: `sdd task check-branch <id>` (it contains the SDD branch, every
commit has the `Task:` trailer, the diff stays inside the task's `files`, nothing under `specs/`
changed); and the reported tests passed. Anything off → leave the task `in-progress` and say what.

**`merge: auto`** → `sdd task land <id>`: rebases the branch on the SDD branch, fast-forwards, sets
`review` and removes the worktree and branch. A conflict → the task stays `in-progress` with its
`branch:`; report it and go on with the other tasks; its dependants stay blocked. Desktop: offer to
archive the task's session.

**`merge: pr`** (a human merges) → `sdd task status <id> in-progress --pr <url>`. Never merge it
yourself: `sdd task reconcile` picks up the merge. Change requests on the PR go to that task's own
session. The merge method is the user's and the repository's; "Rebase and merge" keeps the `Task:`
trailers.

One task id (`/sdd:implement T3`) launches that task, handles its report and stops.
