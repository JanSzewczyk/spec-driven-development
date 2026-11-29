---
name: implement
description: Hand a task to the implementation flow (SDD step 5). Run only when the user explicitly asks for it (types the command or asks to run this step); never start it on your own.
allowed-tools: "*"
argument-hint: "[task-id | all]  # empty = all"
---

# SDD Implement

Hands each task to the project's implementation flow and commits it with the task's id. The
implementer runs the project's checks; `/sdd:review` judges the result against the acceptance criteria.

`sdd` is the SDD CLI (`sdd help`). Exit `2` → act on its `error`. Exit `127` (no Node.js 22.18+) →
read [manual.md](${CLAUDE_PLUGIN_ROOT}/references/manual.md) once and do every `sdd` step by hand.

## 1. Scope

Run `sdd context implement $ARGUMENTS` (no argument = every task not yet `review|done`). **STOP:** →
stop with it; a feature list → show it and ask which one. It prints the feature and epic, the
isolation mode, the tasks in dependency order (id, project, status, ready or blocked by, flow), the
configuration, the §2 commands, what to run first and the files to read now. A task named explicitly
runs even when it is `review`: a re-run for a must-fix blocker of a NOT READY review.

Do what **First** says (`sdd task reconcile --apply`, then `sdd context implement` again). Read every
file under **Read now**: with `isolation: worktree` that is [worktree.md](references/worktree.md)
(steps 3–6 follow it) and, for several tasks, [worktree-all.md](references/worktree-all.md).

## 2. Hand-over

`skill:<name>` → Skill tool, the brief as the argument. `agent:<name>` → Agent tool with that
`subagent_type`, the brief as the prompt. `command:<shell>` → Bash, the brief on stdin.
`in-session` → step 4. Ready tasks with no dependency between them may be handed over together when
the flow runs in the background; otherwise one after another.

## 3. Documentation commit, brief, status

**Documentation commit**, before any status is set (a worktree or sub-session sees only committed
work): `actions.commit` set → hand it `specs/<slug>/` with the message `docs(<slug>): add spec, plan
and tasks`, then `sdd git trailer Epic`; unset → `sdd git commit-docs`.

**Brief.** `sdd task brief <id>` prints it whole: the task, project and path, AC texts, the spec's
Summary, edge cases and non-goals, the plan sections it names, the §2 checks, the §5 rules and what
done means. Pass it as it is; you may drop edge cases and rules that clearly do not touch the task.

**Status.** `sdd task status <id> in-progress` before the hand-over (the first task also moves spec
and plan); `sdd task status <id> review` when the implementer reports done; otherwise leave it and
show what is missing.

**Sibling repositories.** A `repo: true` task: `sdd repo prepare <project>` before the first edit
there (a dirty tree → stop and ask).

## 4. In-session implementation

You are the implementer: load the skills and docs your session has for the project's stack and the
frameworks the task uses, write the tests for the listed ACs with the code, and run the project's
checks from §2 until they pass.

## 5. Commit

After each finished task (status `review`), commit only that task's files, never `specs/`, never
`git add -A`: `actions.commit` when set, else `git add -- <files>` and
`<type>(<slug>): <task title>` (Conventional Commits). Then `sdd git trailer Task <id>`: it adds the
trailer `Task: <EPIC>-T<n>` when the commit lacks it.

Status changes in `tasks.md`, `spec.md` and `plan.md` stay uncommitted; `/sdd:review` commits them.

## 6. Next task and output

Several tasks (`all` or no argument): after each committed task run `sdd task next` and go on with
the next ready task without being asked. Stop when a task is not done (show what is missing) or only
blocked tasks remain (name the blockers).

Report per task: id, flow, status, commit, files changed, any unmet AC. Next: `/sdd:review` when
every task is `review|done`, else the task left. Name it; do not start it.
