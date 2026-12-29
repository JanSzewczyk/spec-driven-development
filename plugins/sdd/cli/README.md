# SDD CLI

`sdd` reads and edits the SDD files of the repository it runs in (`specs/`). Skills call it through
Bash for every deterministic step, so the model does not search, parse or hand-edit those files. Each
skill starts with `sdd context <skill>`. `bin/sdd` is on the Bash `PATH` while the plugin is enabled;
it needs Node.js 22.18+ (TypeScript runs natively) and exits `127` without it, in which case the skill
reads `references/manual.md` once and does the steps by hand.

```bash
sdd help
sdd context implement T2
sdd task brief T2 --role tests
sdd task status T2 in-progress
sdd config set review.checks --add agent:qa
```

Output: Markdown for what a model reads (`context`, `feature diff`, `task brief`, `review show`,
`constitution show`, `doctor check` …), one JSON object for the rest; `--json` gives JSON everywhere.
Exit `0` ok, `1` wrong usage, `2` refused by the files or a rule (the `error` says what to do). A
command that writes adds `changed`: the files it wrote. A skill's STOP from `sdd context` exits `0`
with a `**STOP:**` line.

## Commands

| Command | Writes | What it does |
|---|:-:|---|
| `context <skill> [<arg>]` | | Everything a skill reads first: feature, statuses, AC, research notes (stale ones marked), configuration it uses, §2 commands, the references to read now, what to run first, or why it stops |
| `feature diff [--by-project \| --by-task]` | | Changed, uncommitted and untracked files per repository since the merge base (default branch or `stack-parent`), generated globs left out, project and task per file, the `git diff` command |
| `task next [<id> \| all]` | | Open tasks in dependency order with ready / blocked by, `code` and `tests` roles, and the wave to hand over now |
| `task show <id>` | | One task's fields and full id |
| `task brief <id> [--role code\|tests] [--wave]` | | The hand-over brief: rules of the role (`--wave`: of a shared tree), AC texts, plan sections, `uses`/`provides` signatures, §2 checks and §5 rules inlined, the report to end with |
| `task check` | | tasks.md vs spec.md and plan.md: uncovered or unknown AC, missing dependency, cycle, overlapping files, `uses` without `provides`, planned file with no task, no Contracts across projects, missing path not marked `(new)` |
| `task changes <id>… [--base <sha>]` | | Changed and untracked files since the hand-over: each task's own, the ones outside every task, commits made meanwhile, edits under `specs/` |
| `task new-id` | | The next unused task id |
| `spec ac-next` | | The next AC id, never one the spec used before |
| `research brief <agent> [--project <name>]` | | A research agent's four-part brief (feature Summary and AC or `source.md`, project, sources, boundaries), the note file and its first line with the HEAD sha |
| `review show` | | Verdict, tests, violated rules, failed audits, numbered blockers, accepted, follow-ups; READY adds the publish plan |
| `constitution show [--section 2\|5\|6]` | | §2 commands, §5 rules, §6 testing and coverage targets |
| `epic suggest [<slug>]` | | The Epic id from the slug, unique across specs |
| `capabilities candidates` | | Skills and agents of installed plugins, `~/.claude` and `.claude` |
| `doctor check [--offline]` | | The 7 readiness checks as the doctor's report |
| `config get [<key>]` | | A capabilities.yml value, set or default |
| `config set <key> <value>` | ✓ | One value, validated; `review.checks` takes `--add` / `--remove` |
| `config migrate` | ✓ | capabilities.md → .yml, format-3 `implementation` changes, missing keys, `format`, `$schema` pin |
| `task status <id>[,…] <status> [--reopen]` | ✓ | Task status forward (or the two documented moves back); moves spec and plan with the first and last task |
| `doc status <spec\|plan> <status>` | ✓ | `**Status:**` forward only |
| `task graph` | ✓ | `## Flow` and `Order:` from `depends_on` |
| `spec new <type> <desc>` | ✓ | `specs/<slug>/spec.md` from the template |
| `spec size <S\|M\|L>` | ✓ | `**Size:**` of spec.md (added after `**Type:**` when missing); XL refused |
| `spec ac-tick <ids> [--untick <ids>]` | ✓ | AC checkboxes |
| `review run` | ✓ | Opens `specs/<slug>/review/run-<n>/` and its `.gitignore`; report file, first line and evidence folder per agent |
| `review collect` | ✓ | Copies evidence the last run's reports cite in a temp folder next to them, fixes the links, lists what is missing |
| `review accept <n,…> \| --all --reason` | ✓ | Acceptable blockers → `## Accepted`; none left → READY |
| `constitution add-rule --title --why [--incident]` | ✓ | A `### DO NOT` entry in §5 |
| `git trailer <Task\|Epic> [<id>]` | ✓ | HEAD has the trailer; amended in when missing and unpushed |
| `git commit-docs [--message]` | ✓ | Commits `specs/<slug>/` alone with `Epic:` |
| `repo prepare <project>` | ✓ | A sibling repository on the feature branch |
| `init settings [--add-dir]` | ✓ | Sibling paths in `.claude/settings.json` |
| `init template` | ✓ | Adds to an older `specs/template.md` what this version needs |
| `init workflow [--pr-only]` | ✓ | `.github/workflows/sdd-check.yml` pinned to this version |

## Layout

| File | Role |
|---|---|
| `bin/sdd` | Bash wrapper: checks Node, runs `cli/main.ts` |
| `cli/main.ts` | Parses `sdd <group> <action>` (a command with action `*` takes the next word as its argument), loads every file in `cli/commands/`, prints the result |
| `cli/command.ts` | The `Command` contract, the `Ctx` a command gets (files, git/gh via `run`, `io()` for the async core readers), shared helpers. No `node:` imports |
| `cli/context.ts` | The real `Ctx`: repository root, `node:fs`, `spawnSync` |
| `cli/args.ts` | Argument parsing, `sdd help`, Markdown / JSON rendering |
| `cli/commands/<group>-<action>.ts` | One command each |
| `core/` | The rules, parsers and editors, shared with the mod; git and gh output is handed in |

## Adding a command

1. Put the logic in `core/` as a pure function (text in, text or data out; git output in, decision out).
2. Add `cli/commands/<group>-<action>.ts` exporting `command: Command` (`group`, `action`,
   `summary`, `usage`, `readOnly`, `run(ctx, args, flags)`, sync or async). Read, write and run git
   only through `ctx`; return `text` when a model reads the result. `main.ts` finds it by itself and
   `sdd help` lists it.
3. Test the pure function and the command with `fakeCtx` from `tests/fake-ctx.ts` (files in memory,
   git and gh output scripted by command line) and add it to the contract test in `tests/cli.test.ts`
   (`claude plugin test` loads no `node:` modules, so tests import `command.ts`, never `context.ts`).
4. Call it from the skill that needed the step, add its by-hand version to `references/manual.md`,
   and list it in the table above and in `docs/src/content/docs/{,pl/}reference/cli.mdx`.
