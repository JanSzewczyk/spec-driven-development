---
name: plan
description: Generate the architectural plan from the spec (SDD step 3) — run in Plan Mode. Run only when the user explicitly asks for it (types the command or asks to run this step); never start it on your own.
allowed-tools: Read, Write, Edit, Glob, Grep, Agent, AskUserQuestion, EnterPlanMode, ExitPlanMode, Bash(sdd:*), Bash(git branch:*)
argument-hint: "(optional path to spec.md)"
---

# SDD Plan

The **Plan** phase of SDD. Produce `plan.md`: the architectural and technical **decisions** and the
**scope** of the change. No code.

Run it in **Plan Mode**: the plan is drafted in the session's plan file and the `ExitPlanMode`
approval is the human review — `specs/<slug>/plan.md` is written only after you approve it. The
session is not in Plan Mode → call `EnterPlanMode` first (step 1); declined → no Plan Mode: the
command writes `plan.md` directly and stops for you to read and edit it.

`sdd` is the SDD CLI (`sdd help`). Exit `127` (no Node.js 22.18+) → read
[manual.md](${CLAUDE_PLUGIN_ROOT}/references/manual.md) once and do every `sdd` step by hand.

## Steps

### 1. Load context

- `sdd context plan $ARGUMENTS`: the feature (`specs/<current>/`), its size, Summary and acceptance
  criteria, research files, `projects` and the §2 commands. **STOP:** → stop with it; a feature list
  → show it and ask which one.
- Read the spec in full (Decisions included) and `specs/constitution.md` (stack, conventions,
  architecture, WHAT NOT TO DO).
- **`plan.md` already exists** (`sdd context` says so): read it. It is the base — this run updates
  it: keep every decision, file line and risk that still holds, change only what the spec, the
  research or the user's feedback changed, and say what changed. Do not draft from scratch.
- **Enter Plan Mode** before the research: the session is not in Plan Mode → `EnterPlanMode`
  (the user confirms). Declined or unavailable → continue without it.

### 2. Research

Read the notes **Research** lists (`specs/<slug>/research/*.md`, written by `/sdd:clarify`): the
code to reuse, the patterns, the history, the risks, the library and reference facts. A note marked
stale → re-run its agent before relying on it (`sdd research brief <agent>`, prompt and file as
in [research-brief.md](${CLAUDE_PLUGIN_ROOT}/references/research-brief.md), any of the four).

No `codebase-*.md` (clarify was skipped) → spawn `sdd:codebase-surveyor` (Agent tool) once per
affected project, in one message, each with the prompt `sdd research brief codebase-surveyor
--project <name>` prints (goal and boundaries filled in), and write each note verbatim to the file
it names, under the first line it prints
([research-brief.md](${CLAUDE_PLUGIN_ROOT}/references/research-brief.md)).

`spec.md` links reference sources (mockups, an OpenAPI/protocol spec, ADRs, schemas) and there is
no `research/docs.md` → spawn `sdd:docs-researcher` once with `sdd research brief docs-researcher`
(it lists the links) and write its note to `research/docs.md`; later phases read that file instead
of the raw sources. In Plan Mode no file
but the plan file may be written yet: keep these notes and write them to `research/` together with
`plan.md` once the plan is approved.

### 3. Decide

Where there is a real fork (two sound approaches, a contract shape, a build-vs-reuse choice), ask
1-3 questions with `AskUserQuestion` — your recommendation first — before drafting. Do not park
decisions in *Open questions* that the user can make now.

### 4. Write the plan

The plan carries **decisions and scope, not description**: do not restate the spec or the
constitution, no code, one line per file. Sections (Contracts whenever the change spans more than one project; `none` there when nothing is shared — `sdd task check` asks for it):

```markdown
# Plan: <feature_title>

**Spec:** `specs/<slug>/spec.md`
**Status:** draft

## High-level approach
<1-2 paragraphs: what is built and the key architectural/technical decisions, each with its reason
and the alternative rejected>

## Contracts
<only when projects or layers share one: schema, API, shared type, generated client, migration —
shape and who provides/consumes it>

## File-by-file change list
### <project> (<kind> · <path>)
- `<path>` — <why> (reuses `<existing code>`) [**contract** when others consume it]
- `<path>` (new) — <why>
<!-- Group by project from `projects` (one group, `root`, in a single-app repo). One line per
     file, tests included; `(new)` after the path of a file the change creates. /sdd:tasks turns
     this into tasks, orders contracts first and checks that unmarked paths exist. -->

## Risks & mitigations
- **Risk** … **Mitigation** …

## Open questions for human review
- …
```

Optional, only when they clarify the change: **Data model** (ER diagram when the schema changes),
**Component diagram** (flowchart when the change spans several components or projects), **API
surface** (table), **Testing** (test layers and where tests live, per project, when the
constitution does not settle it). Diagrams are Mermaid. Keep the heading
`Open questions` as is — the board counts its bullets.

### 5. Plan review

**Plan Mode:** write the complete plan (an update: the whole revised plan, with a first line
listing what changed) into the plan file Plan Mode names. **No Plan Mode:** write
`specs/<current>/plan.md`.

`planning.review`: `off` → skip the review; `on` → always; `auto` (default) → skip it when the
spec's `**Size:**` is `S`. Otherwise spawn `sdd:plan-reviewer` (Agent tool) with `mode: plan`, the
feature folder, the path of the plan just written and the affected projects (name, kind, path). Fix
every **P1** in that file and review again; at most 2 rounds. A P1 still open after that → list it
under *Open questions* for the user to decide. Before the next step, tell the user the verdict, the
P1 fixed and the P2/P3 left (not written into the plan). A revision after the user's feedback is not
reviewed again.

### 6. Approve, save, advance

**Plan Mode:** call `ExitPlanMode` (rejected with feedback → revise the plan file and call again,
as often as needed), and once approved write the plan **verbatim** to `specs/<current>/plan.md`
(without the changes line) and the research notes step 2 kept. Approval means "save the plan", not
"build it" — stop there.
**No Plan Mode:** stop for the user to read and edit `specs/<current>/plan.md`; the status stays as
it is until they approve (next step).

Then `sdd doc status spec planned` (a later status stays) — in Plan Mode only after the approval;
without Plan Mode only when the user says the plan is approved, otherwise report it as a draft.
`tasks.md` already exists → the plan changed under it: next step is `/sdd:tasks` (re-run). Report the path and the
next step: `/sdd:tasks` (best after `/clear`; it re-reads `plan.md` from disk). Name the next step; do not start it yourself.

## Constraints

- Write only `plan.md` and missing notes under `research/` (plus the Plan Mode plan file while
  drafting).
- Do not start implementing — that is `/sdd:tasks` + `/sdd:implement`.
