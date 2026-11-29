---
name: retro
description: Turn the lessons of a reviewed feature into WHAT NOT TO DO rules in the constitution (SDD, after /sdd:review). Run only when the user explicitly asks for it (types the command or asks to run this step); never start it on your own.
allowed-tools: Read, Edit, Glob, AskUserQuestion, Bash(sdd:*), Bash(git branch:*)
argument-hint: "(optional path to review.md)"
---

# SDD Retro

The **Retro** step of SDD: after `/sdd:review`, capture what went wrong as rules in
`specs/constitution.md` §5 (WHAT NOT TO DO), so the next feature does not repeat it. It writes
only that section.

`sdd` is the SDD CLI (`sdd help`). Exit `127` (no Node.js 22.18+) → read
[manual.md](${CLAUDE_PLUGIN_ROOT}/references/manual.md) once and do every `sdd` step by hand.

## Steps

### 1. Load

- `sdd context retro $ARGUMENTS`: the feature. **STOP:** → stop with it (no `review.md` → "Run
  `/sdd:review` first."; no constitution → "Run `/sdd:doctor init` first."); a feature list → show it
  and ask which one.
- `sdd review show`: verdict, tests, violated rules, failed audits, blockers and `## Accepted`. Read
  `review.md` itself only for drift and out-of-scope findings it does not list.
- `sdd constitution show --section 5`: the existing WHAT NOT TO DO entries.

### 2. Find lessons

From `review.md` take: blockers and warnings, constitution rules marked violated, items under
`## Accepted`, drift and out-of-scope findings, and failing audits. A lesson is a **repeatable
mistake** another feature could make again — not a one-off bug in this diff.

Drop a lesson that §5 already covers (same rule in other words). No lessons left → say so in one
line and stop.

### 3. Draft the entries

One entry per lesson, in the constitution's format:

```markdown
### DO NOT <what>

**Why:** <the reason: incident, trade-off, upstream constraint>

**Incident:** <feature slug> — <date> — <what happened, one line>
```

`**Why:**` must come from `review.md` or the user. Never invent a reason: where `review.md` gives
none, ask for it.

### 4. Confirm and write

`AskUserQuestion` (multi-select, up to 4 per call): which entries to add; for an entry without a
reason, the question is the reason. A rule that contradicts an existing §5 entry → show both and let
the user decide. Add each chosen entry with
`sdd constitution add-rule --title "<what>" --why "<reason>" --incident "<slug> — <date> — <what happened>"`:
it appends after the existing entries and refuses a title §5 already has.

### 5. Output

- ✅ Added: <titles> to `specs/constitution.md` §5
- ⏭️ Skipped: <titles, and why>

## Constraints

- The only write target is `specs/constitution.md`, section 5.
- Do not touch `review.md`, the root `CLAUDE.md` or any other file.
