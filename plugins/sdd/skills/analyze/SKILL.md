---
name: analyze
description: Find conflicts between spec, plan, tasks and code at any point (SDD diagnostic). Run only when the user explicitly asks for it (types the command or asks to run this step); never start it on your own.
allowed-tools: Read, Glob, Bash, Agent
argument-hint: "(none — works on the current branch)"
---

# SDD Analyze

A read-only diagnostic: where do the spec, plan, tasks and code disagree **right now**? Use it
mid-feature, after changing the spec, or before `/sdd:review`. It edits nothing and runs no tests.

`sdd` is the SDD CLI (`sdd help`). Exit `127` (no Node.js 22.18+) → read
[manual.md](${CLAUDE_PLUGIN_ROOT}/references/manual.md) once and do every `sdd` step by hand.

## Steps

### 1. Verify

`sdd context analyze`: the feature and its task statuses. **STOP:** → stop with it; a feature list →
show it and ask which one. Then `sdd feature diff --by-task` and `sdd task check`. Invoke
`spec-verifier` once (Agent tool) with the feature folder and the feature diff (generated globs
already left out).

### 2. Classify

Combine its result with the task statuses:

- an unmet AC whose task is `draft` or `in-progress` → **progress** (not done yet, not an error);
- an unmet AC whose task is `review` or `done`, or that no task serves → **gap**;
- out-of-scope changes, non-goal violations, every `drift` item and every `sdd task check` problem → **findings**.

### 3. Report

Short, in chat: AC met / pending / gaps, then the findings, at most about 10, each with `file:line`.
For each, the next move:

- unmet AC of an implemented task → `/sdd:implement <task>`
- plan or tasks do not cover an AC → edit `plan.md`, then `/sdd:tasks`
- ambiguous or outdated spec → `/sdd:clarify`
- nothing wrong → `/sdd:review` when every task is `review|done`

Quote task ids, AC ids and file paths; never flag the generated globs.
