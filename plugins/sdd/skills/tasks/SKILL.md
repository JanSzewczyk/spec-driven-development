---
name: tasks
description: Split the plan into self-contained, Jira-like tasks (SDD step 4). Run only when the user explicitly asks for it (types the command or asks to run this step); never start it on your own.
allowed-tools: Read, Write, Edit, Glob, Grep, Skill, Agent, Bash(sdd:*), Bash(git branch:*), Bash(git status:*), Bash(git add:*), Bash(git commit:*), Bash(git log:*)
argument-hint: "(optional path to plan.md)"
---

# SDD Tasks

Split `plan.md` into **tasks an implementer can take as they are**: what to build, where, and which
acceptance criteria it must satisfy. No code, and no agents or models in the tasks.

`sdd` is the SDD CLI (`sdd help`). Exit `2` → act on its `error`. Exit `127` (no Node.js 22.18+) →
read [manual.md](${CLAUDE_PLUGIN_ROOT}/references/manual.md) once and do every `sdd` step by hand.

## 1. Load context

- `sdd context tasks $ARGUMENTS`: the feature, its size and acceptance criteria, `projects`,
  `planning.review`, `actions.commit`. **STOP:** → stop with it; a feature list → show it and ask which
  one.
- Read `plan.md`, and when they exist `tasks.md` (a re-run) and `research/risks.md`: each risk goes to
  `notes:` of the tasks it touches.

## 2. Decompose

One **Epic** per feature; work that feels like several Epics should have been several specs → say so.

A **task** is a ticket: one project, one coherent slice of behaviour, a few hours to a day (a screen
with its state and data loading, a set of endpoints with logic and storage, a migration, a CLI
command). Never a layer or a micro-step ("the form", "the service"). Tests belong to the task that
delivers the behaviour.

- **Coverage:** every AC has a task, every task serves an AC, every file of the plan's change list is in
  some task's `files`.
- **Contracts:** one shared between projects (schema, generated client, shared types, migration) is its
  own task in the project that owns it; consumers depend on it. Cross-project verification (e2e) is a
  task that depends on what it exercises.
- **`depends_on`:** only when a task needs another's result or touches the same files, never for list
  order.
- **Shared code goes first:** independent tasks run at the same time in one working tree, so their
  `files` must not overlap. What two of them need (a type, a component, routing, translations) goes to
  an earlier task both depend on.
- **Interfaces:** what a task hands to a later one is a `provides:` item of the task that builds it
  and a `uses:` item of each task that needs it, with the same signature in backticks
  (`` `POST /login {email, password} → 200 | 401 | 423` ``, `` `createSession(userId: string): Promise<Session>` ``).
  Code that already exists goes in `scope`, not in `uses`.
- **No copies:** refer to AC ids and plan sections; `sdd task brief` inlines them for the implementer.

## 3. Write `specs/<slug>/tasks.md`

`<EPIC>` comes from `sdd epic suggest` (capital letters, never changed once written); exit `2` → ask the
user for one.

````markdown
# Tasks: <feature_title>

**Spec:** `specs/<slug>/spec.md`  **Plan:** `specs/<slug>/plan.md`
**Epic:** <EPIC>

## Epic: <feature_title>

### T1: <title>
project: <name from `projects`; `root` in a single-app repo>
status: draft
depends_on: []
acceptance: AC1, AC3
plan: <headings of the plan sections it implements, e.g. Contracts, File-by-file change list › api>
scope:
- <concrete action: behaviour, state, edge case from the AC>
files: <expected paths or globs, relative to the spec repo>
uses:
- `<signature>` — <optional: what for>
provides:
- `<signature>` — <optional: who needs it>
tests: none <only on a task that changes no behaviour>
notes: <a constraint, a risk, a plan-review P2, a constitution rule that applies here; several → `- ` bullets>
````

- Leave out `uses`, `provides` and `notes` when empty.
- `tests: none` skips the tester: only on a task that changes no behaviour (configuration, assets, a
  rename), with the reason in `notes`. Leave the line out of every other task.

**Re-run** (`tasks.md` exists): update it.

- Keep the Epic id and each task's id, `status`, `branch:` and `pr:` lines. New tasks take
  `sdd task new-id`.
- A task that is `in-progress`, `review` or `done` keeps its `scope`. The change touches it →
  `sdd task status <id> draft --reopen`, and say so.
- Remove a task no longer needed only while it is `draft`; otherwise report it and leave it.

Then `sdd task graph` writes `## Flow` and the `Order:` line; run it again whenever a `depends_on`
changes. Never edit either by hand.

## 4. Check

`sdd task check`: fix every problem and re-run until it is clean. A plan problem is fixed in `plan.md`.

## 5. Review

Skip when `planning.review` is `off`, or `auto` and the spec's `**Size:**` is `S`.

1. Spawn `sdd:plan-reviewer` (Agent tool) with `mode: tasks`, the feature folder, the affected projects
   (name, kind, path) and the clean `sdd task check` output.
2. Fix every **P1** in `tasks.md` or `plan.md`, re-run `sdd task check` and review again, at most 2 fix
   rounds. A P1 still open → show it and ask the user: commit anyway or stop.
3. Each P2 becomes a bullet under `notes:` of the task it concerns (none named: the task serving that
   AC), so the implementer sees it; P3 goes to the report only.

## 6. Commit and report

`sdd doc status plan tasks-ready`, then commit `specs/<slug>/` only, with the message
`docs(<slug>): add spec, plan and tasks` (a re-run: `docs(<slug>): update tasks`):

- `actions.commit` set → hand it the folder and the message, then `sdd git trailer Epic`.
- Unset → `sdd git commit-docs` (a re-run: `--message "docs(<slug>): update tasks"`).

Report the task count, projects, review (verdict, P1 fixed, P2/P3 left), every change made to the
approved `plan.md`, the commit and the `Order:` line. Next: `/sdd:implement T1` or `/sdd:implement all`,
best after `/clear`; do not start it. Write nothing but `tasks.md` and `plan.md`.
