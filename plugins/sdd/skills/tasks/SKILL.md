---
name: tasks
description: Split the plan into self-contained, Jira-like tasks (SDD step 4). Run only when the user explicitly asks for it (types the command or asks to run this step); never start it on your own.
allowed-tools: Read, Write, Edit, Glob, Grep, Skill, Agent, Bash(sdd:*), Bash(git branch:*), Bash(git status:*), Bash(git add:*), Bash(git commit:*), Bash(git log:*)
argument-hint: "(optional path to plan.md)"
---

# SDD Tasks

The **Tasks** phase of SDD. Turn `plan.md` into a list of **tasks you could hand to an
implementer as they are**: each says what to build, where, and which acceptance criteria it must
satisfy. You plan and describe; you do not implement and you do not choose agents or models —
`/sdd:implement` hands each task to the project's implementation flow.

`sdd` is the SDD CLI (`sdd help`). Exit `2` → act on its `error`. Exit `127` (no Node.js 22.18+) →
read [manual.md](${CLAUDE_PLUGIN_ROOT}/references/manual.md) once and do every `sdd` step by hand.

## Steps

### 1. Load context

- `sdd context tasks $ARGUMENTS`: the feature, its acceptance criteria, `projects`, `actions.commit`.
  **STOP:** → stop with it; a feature list → show it and ask which one.
- Read the feature's `plan.md`, `research/risks.md` when it exists (its risks become `notes:` of
  the tasks they touch), and `tasks.md` when it already exists (a re-run after the plan or the spec
  changed).

### 2. Decompose

Hierarchy: **Epic → Task**. The Epic is the feature, exactly one per `/sdd:spec` run (work that
feels like several Epics should have been separate specs — say so instead of inventing Epics).

A **task is a ticket**: one project, one coherent slice of behaviour, typically a few hours to a
day — a whole screen with its state and data loading, a set of endpoints with their logic and
storage, a migration, a CLI command. Not a layer, not a micro-step: no task for "the form", for "the
tests" or for "the service" of one unit. Tests belong to the task that delivers the behaviour.

- Every spec AC is covered by at least one task; every task serves at least one AC.
- A contract shared between projects (schema, generated client, shared types, migration) is its
  own task in the project that owns it; consumers depend on it. Cross-project verification (e2e) is
  a task that depends on what it exercises.
- `depends_on` only where a task needs another's result or touches the same files. Never because
  of list order.
- **Shared code goes first.** Tasks that do not depend on each other are implemented at the same
  time in one working tree, so their `files` must not overlap: what two of them need (a type, a
  shared component, routing, translations) belongs to an earlier task both depend on.
- **Interfaces are explicit.** What a task hands to a later one (an endpoint, a shared type, a
  schema, a generated client, an exported function) is a `provides:` item of the task that builds
  it and a `uses:` item of each task that needs it, with the **same signature in backticks**
  (`` `POST /login {email, password} → 200 | 401 | 423` ``, `` `createSession(userId: string): Promise<Session>` ``).
  `uses` names only what tasks of this Epic provide; code that already exists goes in `scope`.
- Every file in the plan's *File-by-file change list* belongs to some task's `files`.
- **Do not copy the plan or the spec.** Refer to AC ids and plan sections; `/sdd:implement` inlines
  them into the brief when it hands the task over (`sdd task brief`).

### 3. Epic id

The Epic gets an id that never changes: capital letters only, for example `ULOG`. Tasks keep
their `T<n>` headings; the full id of a task is `<EPIC>-T<n>` (`ULOG-T3`). It is what
`/sdd:implement` puts in commit trailers.

`sdd epic suggest`: an existing `**Epic:**` is kept; otherwise the id from the slug, unique across
`specs/*/tasks.md`. Exit `2` (no free id) → ask the user for one.

### 4. Write `specs/<current>/tasks.md`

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
plan: <plan sections this task implements>
scope:
- <concrete action>
- <concrete action>
files: <expected paths or globs, relative to the spec repo>
uses:
- `<signature>` — <optional: what for>
provides:
- `<signature>` — <optional: who needs it>
tests: none <optional — only for a task that changes no behaviour>
notes: <optional — a constraint, a risk from research, or a constitution rule that applies here>
````

`scope` is the list of actions, specific enough to start from (behaviours, states, edge cases from
the AC). `acceptance` is measurable via the spec's AC ids. `plan` names the plan's sections by their
heading (`Contracts, File-by-file change list › api`): `sdd task brief` inlines exactly those. Write
`depends_on: []` when the task waits for nothing; omit `uses`, `provides` and `notes` when nothing
applies. `sdd task brief` hands the implementer the signatures it uses and must provide.

`tests: none` skips the tester for that task: only when it changes no behaviour (configuration,
assets, a rename), with the reason in `notes`. In every other task leave the line out.

**Re-run** (a `tasks.md` exists): update it, do not start over. Keep the `**Epic:**` id (an old
file without one gets one) and each existing task's id, `status`, `branch:` and `pr:` lines; a task
that is `in-progress`, `review` or `done` keeps its `scope` unless the change touches it — then
`sdd task status <id> draft --reopen` and say so. New tasks take `sdd task new-id`; a task no longer
needed is removed only while `draft`, otherwise report it and leave it.

Then `sdd task graph`: it writes `## Flow` (the Mermaid dependency graph above the tasks) and the
`Order:` line from `depends_on`. Never edit either by hand.

### 5. Check, advance, commit, report

`sdd task check` lists what to fix: an AC with no task, a task with no AC, an unknown AC, a missing
dependency, a cycle, two independent tasks with overlapping `files`, a `uses` with no matching
`provides` (or without a `depends_on` on it), a planned file in no task, tasks in several projects
with no `## Contracts` in the plan, a path the plan does not mark `(new)` that does not exist. Fix and
re-run until it is clean; a plan problem is fixed in `plan.md`.

**Plan review.** `planning.review`: `off` → skip it; `on` → always; `auto` (default) → skip it when
the spec's `**Size:**` is `S`. Otherwise spawn `sdd:plan-reviewer`
(Agent tool) with `mode: tasks`, the feature folder, the affected projects (name, kind, path) and
the clean `sdd task check` output. Fix every **P1** in `tasks.md` or `plan.md` (only those two files), re-run
`sdd task check`, and review again; at most 2 rounds. A P1 still open after that → show it and ask
the user whether to commit anyway or stop. P2 and P3 go to the report, not into the files.

`sdd doc status plan tasks-ready` (a later status stays).

**Commit the documentation.** The spec, plan and tasks are the whole documentation of the feature,
and nothing earlier commits them. `actions.commit` set → hand it `specs/<slug>/` only with the message
`docs(<slug>): add spec, plan and tasks` (a re-run: `docs(<slug>): update tasks`), then
`sdd git trailer Epic`. Unset → `sdd git commit-docs` (a re-run: `--message "docs(<slug>): update
tasks"`): it commits `specs/<slug>/` only with the trailer `Epic: <EPIC>`, does nothing when the folder
is clean, and refuses off the feature branch (say so).

Report the task count, projects, the plan review (verdict, P1 fixed, P2/P3 left), every change made
to the already approved `plan.md`, the commit and the `Order:` line. Next: `/sdd:implement T1` (one task) or `/sdd:implement all`; best after
`/clear` — it re-reads `tasks.md` from disk. Name the next step; do not start it yourself.

Write only `tasks.md` and, for a check or a P1 finding, `plan.md`. Do not write code.
