# Research: triage, agents and briefs

Read this when a step sizes a feature or hands research to agents (`/sdd:clarify`, the fallback in
`/sdd:plan`). Research collects facts; it does not design the solution.

## Size

Decide after a quick look at the repository: at most 5 Glob/Grep calls on the nouns of the
description, per affected project. Record it with `sdd spec size <S|M|L>`.

`planning` in `specs/capabilities.yml` changes the defaults below: `research: off` runs no agent,
`review: on | off` overrides the last column, `agents` adds agents to every size but `XL`.

| Size | Signals | Research agents | Plan review in `/sdd:plan` and `/sdd:tasks` |
|---|---|---|---|
| `S` | 1–3 files, one module, a bug fix | `codebase-surveyor` | no |
| `M` | 4–15 files, one project or a simple change across two | + `history-analyst`; + `docs-researcher` when a library or a linked source is involved | yes |
| `L` | more than 15 files, a new module, a contract between projects | all four, `codebase-surveyor` once per project | yes |
| `XL` | several independent subsystems | none | — |

`XL`: do not size it. Propose how to split the work into separate specs (one `/sdd:spec` each),
and stop. A spec with no `**Size:**` counts as `M`.

## Running the agents

Spawn every agent of the row **in one message**, so they run in parallel (Agent tool,
`subagent_type` `sdd:<name>`). `codebase-surveyor` runs once per affected project. Each prompt
comes from `sdd research brief <agent> [--project <name>]`: it prints the brief, the note file and
the note's first line. Research agents are read-only: each returns its note, and the skill writes it
**verbatim** to that file, under the first line
`<!-- <agent> · <date> · <HEAD short sha> · brief: <goal> -->`:

| Agent | File |
|---|---|
| `codebase-surveyor` | `codebase-<project>.md` (`--project` required with several projects) |
| `history-analyst` | `history.md` |
| `docs-researcher` | `docs.md` |
| `risk-analyst` | `risks.md` |
| a `planning.agents` entry | `<name>.md` |

A note that already exists is kept, unless the user asks for a new run or `sdd context` marks it
**stale** on the **Research:** line: a path the note cites changed since the sha in its header. Re-run
the agent of a stale note. A note whose header has no sha (the older header) is never marked; a
`stale check failed` note (its sha left the history after a rebase) is re-run as well. Paths in a
sibling repository are checked only for that project's `codebase-<project>.md`. The pasted
description lives in `research/source.md` (written by `/sdd:spec`).

## The brief

Every prompt has four parts. Without them agents duplicate work or leave gaps. `sdd research
brief` fills all but the goal and the boundaries; replace those two placeholders:

```text
GOAL: <the one question this agent answers for this feature>
  Feature: <Summary, acceptance criteria — or the description from research/source.md>
OUTPUT: the format in your instructions, at most 40 lines, every fact with path:line or a source.
TOOLS AND SOURCES: <the project path(s), the paths or libraries to start from>
  Start broad, then narrow. About 25 tool calls at most.
BOUNDARIES: <directories in and out of scope>. Do not propose a solution. Do not edit files.
```

## Using the notes

The notes are input, not documents: the spec and the plan do not copy them.
- `/sdd:clarify`: contradictions between the description and the code are gaps; a question the
  notes answer is settled without asking and recorded under **Decisions** with its source.
- `/sdd:plan`: reuse, patterns and risks shape the decisions and the change list; `docs.md` is the
  cache of reference sources.
- `/sdd:tasks`: `risks.md` becomes `notes:` of the tasks it touches.
