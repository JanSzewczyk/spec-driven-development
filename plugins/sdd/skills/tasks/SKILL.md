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
- Read the feature's `plan.md`, and `tasks.md` when it already exists (a re-run after the plan or
  the spec changed).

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
- **Do not copy the plan or the spec.** Refer to AC ids and plan sections; `/sdd:implement` inlines
  them into the brief when it hands the task over (`sdd task brief`).

### 3. Epic id

The Epic gets an id that never changes: capital letters only, for example `ULOG`. Tasks keep
their `T<n>` headings; the full id of a task is `<EPIC>-T<n>` (`ULOG-T3`). It is what
`/sdd:implement` puts in commit trailers and task branch names.

`sdd epic suggest`: an existing `**Epic:**` is kept; otherwise the id from the slug, unique across
`specs/*/tasks.md`. Exit `2` (no free id) → ask the user for one.

Then name the session after the Epic: the session has a tool that renames it (Claude Code Desktop:
`mcp__ccd_session_mgmt__set_session_title`, load it with ToolSearch when deferred) → set this
session's title (`session_id: "self"`) to `<EPIC> <feature_title>` (`ULOG User Login`), with
`feature_title` from the spec's `# Feature:` heading. No such tool, or the rename is declined → go on
without it.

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
notes: <optional — a constraint or constitution rule that applies here>
````

`scope` is the list of actions, specific enough to start from (behaviours, states, edge cases from
the AC). `acceptance` is measurable via the spec's AC ids. `plan` names the plan's sections by their
heading (`Contracts, File-by-file change list › api`): `sdd task brief` inlines exactly those. Write
`depends_on: []` when the task waits for nothing; omit `notes` when nothing applies.

**Re-run** (a `tasks.md` exists): update it, do not start over. Keep the `**Epic:**` id (an old
file without one gets one) and each existing task's id, `status`, `branch:` and `pr:` lines; a task
that is `in-progress`, `review` or `done` keeps its `scope` unless the change touches it — then
`sdd task status <id> draft --reopen` and say so. New tasks take `sdd task new-id`; a task no longer
needed is removed only while `draft`, otherwise report it and leave it.

Then `sdd task graph`: it writes `## Flow` (the Mermaid dependency graph above the tasks) and the
`Order:` line from `depends_on`. Never edit either by hand.

### 5. Check, advance, commit, report

`sdd task check` lists what to fix: an AC with no task, a task with no AC, an unknown AC, a missing
dependency, a cycle, two independent tasks with overlapping `files`. Fix and re-run until it is clean.

`sdd doc status plan tasks-ready` (a later status stays).

**Commit the documentation.** The spec, plan and tasks are the whole documentation of the feature,
and nothing earlier commits them. `actions.commit` set → hand it `specs/<slug>/` only with the message
`docs(<slug>): add spec, plan and tasks` (a re-run: `docs(<slug>): update tasks`), then
`sdd git trailer Epic`. Unset → `sdd git commit-docs` (a re-run: `--message "docs(<slug>): update
tasks"`): it commits `specs/<slug>/` only with the trailer `Epic: <EPIC>`, does nothing when the folder
is clean, and refuses off the feature branch (say so).

Report the task count, projects, the commit and the `Order:` line. Next: `/sdd:implement T1` (one task) or `/sdd:implement all`; best after
`/clear` — it re-reads `tasks.md` from disk. Name the next step; do not start it yourself.

Do not write code.
