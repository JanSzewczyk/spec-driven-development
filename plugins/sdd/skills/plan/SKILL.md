---
name: plan
description: Generate the architectural plan from the spec (SDD step 3) — run in Plan Mode. Run only when the user explicitly asks for it (types the command or asks to run this step); never start it on your own.
allowed-tools: Read, Write, Edit, Glob, Grep, Agent, AskUserQuestion, EnterPlanMode, ExitPlanMode, Bash(sdd:*), Bash(git branch:*)
argument-hint: "(optional path to spec.md)"
---

# SDD Plan

Write `plan.md`: the technical **decisions** and the **scope** of the change. No code. The user's
approval in Plan Mode is the human review.

`sdd` is the SDD CLI (`sdd help`). Exit `127` (no Node.js 22.18+) → read
[manual.md](${CLAUDE_PLUGIN_ROOT}/references/manual.md) once and do every `sdd` step by hand.

## 1. Load context

- `sdd context plan $ARGUMENTS`: the feature, its size and acceptance criteria, research notes,
  `projects`, `planning.review`, the §2 commands. **STOP:** → stop with it; a feature list → show it
  and ask which one.
- Read all of `spec.md` and `specs/constitution.md`.
- `plan.md` already exists → read it and update it: keep every decision, file line and risk that still
  holds, change only what the spec, the research or the user's feedback changed, and tell the user
  what changed.
- Not in Plan Mode → call `EnterPlanMode`. Declined or unavailable → go on without it.

## 2. Research

Read every note listed under **Research:**. Run an agent only for what is stale or missing:

| Case | Agent |
|---|---|
| a note marked stale | the agent that wrote it |
| no `codebase-*.md` | `sdd:codebase-surveyor`, once per affected project (`--project <name>`) |
| the spec links reference sources (mockups, API specs, ADRs, schemas) and there is no `docs.md` | `sdd:docs-researcher` |

Spawn them in one message. Each prompt is what `sdd research brief <agent>` prints, with the goal and
boundaries filled in ([research-brief.md](${CLAUDE_PLUGIN_ROOT}/references/research-brief.md)). Write
each note verbatim to the file the brief names, under the first line it prints; in Plan Mode keep the
notes and write them in step 6.

## 3. Decide

A real fork (two sound approaches, a contract shape, build or reuse) → ask the user 1-3 questions with
`AskUserQuestion`, your recommendation first. *Open questions* is only for what the user cannot decide
now.

## 4. Draft

Write the complete plan to the plan file Plan Mode names (an update starts with one line listing what
changed), or to `specs/<slug>/plan.md` without Plan Mode. Do not restate the spec or the constitution.

```markdown
# Plan: <feature_title>

**Spec:** `specs/<slug>/spec.md`
**Status:** draft

## High-level approach
<1-2 paragraphs: what is built; each key decision with its reason and the rejected alternative>

## Contracts
<schema, API, shared type, generated client, migration: its shape, who provides and who consumes it>

## File-by-file change list
### <project> (<kind> · <path>)
- `<path>` — <why> (reuses `<existing code>`) [**contract** when others consume it]
- `<path>` (new) — <why>

## Risks & mitigations
- **Risk** … **Mitigation** …

## Open questions
- …
```

- **Headings:** keep them exactly as written, optional sections as `##`: the CLI and the board match them.
- **Contracts:** required when the change spans several projects (`none` when they share nothing);
  otherwise only when layers share one.
- **Change list:** one group per project from `projects`, one line per file, tests included. Mark
  every file the change creates `(new)`: `sdd task check` looks for the others on disk.
- **Optional sections**, only when they clarify the change: *Data model* (ER diagram), *Component
  diagram*, *API surface* (table), *Testing* (layers and where tests live, when the constitution does
  not settle it). Diagrams are Mermaid.

## 5. Review

Skip when `planning.review` is `off`, or `auto` and the spec's `**Size:**` is `S`.

1. Spawn `sdd:plan-reviewer` (Agent tool) with `mode: plan`, the feature folder, the path of the draft
   and the affected projects (name, kind, path).
2. Fix every **P1** in the draft and review again, at most 2 fix rounds. A P1 still open → add it to
   *Open questions*.
3. Tell the user the verdict, the P1 fixed and the P2/P3 left. P2/P3 stay out of the plan.

## 6. Approve and save

- **Plan Mode:** call `ExitPlanMode`. Rejected → revise the draft and call it again, without a new
  review. Approved → write the plan verbatim (without the line listing changes) to
  `specs/<slug>/plan.md`, and the notes kept in step 2 to `research/`.
- **No Plan Mode:** ask the user to read and edit `specs/<slug>/plan.md`. It stays a draft, and you stop
  here, until they say it is approved.

After the approval: `sdd doc status spec planned`, then report the path and the next step, `/sdd:tasks`
(a re-run when `tasks.md` exists; best after `/clear`). Approval means "save the plan", not "build it":
do not start the next step. Apart from the Plan Mode plan file, write nothing but `plan.md` and the
notes.
