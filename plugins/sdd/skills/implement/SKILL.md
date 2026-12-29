---
name: implement
description: Implement the feature's tasks with the configured code and test agents (SDD step 5). Run only when the user explicitly asks for it (types the command or asks to run this step); never start it on your own.
allowed-tools: "*"
argument-hint: "[task-id | all]  # empty = all"
---

# SDD Implement

This session orchestrates: it hands each task to a code implementer and then to a tester, runs the
checks itself and makes one commit per task. `/sdd:review` judges the result against the acceptance
criteria.

Running this command is the user's request to start the agents configured in
`specs/capabilities.yml`: start them without asking, and wait for each one's result before the step
that needs it. Never write or guess a report.

`sdd` is the SDD CLI (`sdd help`). Exit `2` → act on its `error`. Exit `127` (no Node.js 22.18+) →
read [manual.md](${CLAUDE_PLUGIN_ROOT}/references/manual.md) once and do every `sdd` step by hand.

## 1. Scope

Run `sdd context implement $ARGUMENTS`. **STOP:** → stop with it; a feature list → show it and ask
which one. It prints the feature and epic, `developer_tests`, `parallel`, `fix_rounds`, **Next:** (the
wave: the tasks to do now), each task's project, status, `code` and `tests`, the configuration and the
§2 commands.

- No argument or `all`: every task not yet `review|done`, wave after wave, without asking in between.
- A task id: that task only, a `review` one too.
- After a NOT READY review, `/sdd:review` has set the tasks to fix back to `in-progress`: `all` takes
  them, and `sdd task brief` puts each task's blockers in its brief.
- Every task `review|done` and none named → say so; next is `/sdd:review`.

## 2. Before the first task

1. A `repo: true` project in scope: `sdd repo prepare <project>` (a dirty tree stops).
2. `git status --porcelain --untracked-files=all`: changes outside `specs/` → stop and list them.
   Exception: the **Next** tasks are `in-progress` (a resumed run): show the changes and go on from
   them.
3. Documentation commit: `actions.commit` set → hand it `specs/<slug>/` with the message
   `docs(<slug>): add spec, plan and tasks` while one of those three is new to git, else
   `docs(<slug>): update spec, plan and tasks`, leaving out a `review.md` that is not READY
   and `review/`, then `sdd git trailer Epic`; unset → `sdd git commit-docs` (it leaves them out itself).
4. Note what under `specs/` is still changed: it is not the implementer's when step 4.2 lists it.

## 3. Roles

| `code` / `tests` | How to hand over |
|---|---|
| `agent:<name>` | Agent tool, `subagent_type: <name>`, the brief as the prompt |
| `skill:<name>` | Skill tool, the brief as the argument |
| `command:<shell>` | Bash, the brief on stdin |
| `code: in-session` | you implement: load the skills and docs for the stack and follow the brief |
| `tests: none` | no tester; the brief says whether the implementer writes the tests (a task marked `tests: none` needs none) |

## 4. One wave

Record `git rev-parse HEAD` as `<base>`. `sdd task status <id> in-progress` for each task (a `review`
task keeps its status). A wave of several tasks: start all their agents in one message, wait for all
of them before the next step, and add `--wave` to every brief.

### 4.1 Code

`sdd task brief <id> --role code` is the brief; pass it as it is (you may drop edge cases and §5 rules
that clearly do not touch the task). The reply ends with a report block; missing → ask the same agent
for it.

- `Status: blocked` → needs a decision: ask the user; anything else: the task failed (step 5).
- `Status: partial` → hand back what is missing (a fix round).
- Wave only: a file outside the task reported under `Not done` → once every code implementer has
  finished, hand those tasks back one at a time, with the `--role code` brief without `--wave`.

### 4.2 Check

`sdd task changes <id>… --base <base>`, then the typecheck and lint of each touched project (§2).

- A commit, or a change under `specs/` made by an implementer → stop and report it.
- A file outside every task: keep it when the task needs it (tests often are); in a wave, assign it to
  a task by the reports' `Files:`.
- A check fails → hand the output back to the code implementer (a fix round).

### 4.3 Tests

Only when the task's `tests` is not `none`. The tester's prompt: `sdd task brief <id> --role tests`,
then `## Developer report` (the code report, verbatim) and `## Changed files` (from step 4.2). The
tester leaves each defect as a failing test and a row of its Defects table.

### 4.4 Fix rounds

Defects → give the table verbatim to the code implementer, then have the tester check again. Reuse the
same agent with `SendMessage`; not possible → start a new one with the brief, its previous report and
the table. In a wave: all code implementers first, then the testers.

- A round is one hand-back to the code implementer, whatever the reason; `fix_rounds` per task.
- A fault in a test, not in the code → back to the tester (not a round).
- The implementer says a defect is wrong → ask the user, with both sides.
- No rounds left and still failing → the task failed (step 5).

### 4.5 Gate

Run test, typecheck and lint of every touched project yourself (§2), once for the whole wave: a report
is not proof. Then its `e2e`, when §2 has one, after every agent of the wave has finished: a tester in
a wave cannot run it, so this is where end-to-end tests run. Red → step 4.4. The wave wrote
end-to-end tests and §2 has no `e2e` → say in the report that they were not run.

## 5. Close

**Record what changed.** A `Deviations:` line of a report, or a fix round that changed a value,
signature or mechanism the documents name: write what was built into `plan.md` (its section) and into
the task's `scope` / `provides` in `tasks.md` (and the `uses` of its consumers), then `sdd task check`.
A decision in `spec.md` that no longer holds: add a line under `## Decisions`. An acceptance
criterion changes only when the user says so.

For each task, one at a time:

1. `sdd task status <id> review`.
2. Commit its files only (its own from `sdd task changes` plus those you assigned to it; never
   `specs/`, never `git add -A`):
   - `actions.commit` set → hand it those paths; once its commit exists, `sdd git trailer Task <id>`
     (it amends `HEAD`, so never run it before the commit);
   - else `git add -- <files>`, then
     `git commit -m '<type>(<slug>): <task title>' --trailer 'Task: <EPIC>-T<n>' -- <files>`.

A `repo: true` task is committed in its repository (`git -C <path>`), with the same `--trailer`.
Status changes and recorded deviations in `tasks.md`, `spec.md` and `plan.md` stay uncommitted;
`/sdd:review` commits them.

**Failed task:** it stays `in-progress` with its changes uncommitted, and no further wave starts. The
other tasks of its wave are committed only when every gate error is in files of the failed task;
otherwise commit nothing and say why.

## 6. Next wave and output

After a wave with no failed task: `sdd task next`, and go on with its wave without being asked. Stop
when a task failed or only blocked tasks remain (name the blockers).

Report per task: id, who wrote code and tests, status, commit, files changed, fix rounds used, unmet
ACs, open defects, follow-ups. Next: `/sdd:review` when every task is `review|done`, else the task
left. Name it; do not start it.
