# CLAUDE.md

Guidance for Claude Code (claude.ai/code) in this repository.

## What this repo is

A **plugin marketplace**, not an application. One plugin, `plugins/sdd`: the Spec-Driven Development framework with 11 skills (`/sdd:<name>`), 7 sub-agents (4 research agents, plan-reviewer, spec-verifier, reviewer), a mod that registers the `doctor_check` tool and the board side panel (`/sdd-dashboard`), and the SDD CLI (`bin/sdd`). Behavior is Markdown prompts; the only code is TypeScript. The board was the separate `sdd-board` plugin up to 0.9.7; `renames` in `marketplace.json` moves its installs to `sdd`.

`sdd` is installed into a *target* project (`/plugin install sdd@spec-driven-development`) and works on that project's `specs/` and git repo. Here you edit the plugin; to see behavior, exercise it against a separate target project. Paths below are relative to `plugins/sdd/` unless stated.

## Commands

No `npm`/`make` and no build step. Tests:

- `cd plugins/sdd && claude plugin test` (doctor check rules, SDD CLI, board)
- `scripts/gen-schema.sh` after editing `schemas/capabilities.schema.json` (CI runs it with `--check`). `node scripts/check-capabilities.ts` checks the `capabilities.yml` contract.

Skills are exercised by running them against a target project. Smoke test: `/sdd:doctor check` on a fresh project → `/sdd:doctor init` → `check` again; verify by hand that artifacts landed under the **repo root** (not the plugin) and that a re-`init` is idempotent. Try the panel with `claude --plugin-dir plugins/sdd` in a project that has `specs/`, then `/sdd-dashboard`.

## Architecture

A fixed pipeline of slash commands, each writing artifacts under `specs/<feature-slug>/`:

```
/sdd:constitution → /sdd:spec → /sdd:clarify → /sdd:plan → /sdd:tasks → /sdd:implement → /sdd:review
```

Plugin assets, wired by `.claude-plugin/plugin.json`:

- **`skills/<name>/SKILL.md`**: the 11 commands. YAML frontmatter (`name`, `description`, `argument-hint`, `allowed-tools`), no `disable-model-invocation`: each description says the skill runs only on an explicit user request, so Claude starts a phase when asked ("run plan") and never on its own. The *body is the instruction set Claude executes*; editing behavior means editing prose. `spec` creates the branch + skeleton; `tasks` writes self-contained tasks; `implement` orchestrates the code and test agents in `capabilities.yml`; `review` orchestrates the verification agents (tests and audits together, then `e2e`, then the extra checks one at a time); `retro` turns review lessons into WHAT NOT TO DO entries; `capabilities` scans installed skills/agents and, after confirmation, fills `implementation`, `actions` and `review`. No skill runs `context: fork`: `plan` needs `ExitPlanMode` and several need `AskUserQuestion`, which sub-agents lack.
- **`references/*.md`**: text shared by skills, linked as `${CLAUDE_PLUGIN_ROOT}/references/<file>.md`: `capabilities` (every key, value and default), `status-lifecycle` (the rules the status commands enforce), `formats` (artifact sections, the 7 doctor checks), `manual` (what every `sdd` command does, by hand: read only on exit 127). A block goes here when ≥2 skills repeat it and it exceeds ~5 lines.
- **`bin/sdd` + `cli/`**: the SDD CLI, on the Bash `PATH` while the plugin is enabled (Node.js 22.18+; exit 127 without it and the skill reads `references/manual.md`). Every skill starts with `sdd context <skill>` (feature, statuses, AC, the configuration and §2 commands it uses, the references to read now, or a `**STOP:**` line) and does every deterministic read or edit of SDD files through a command: briefs, diffs, statuses, task graph, the changes of a hand-over, trailers, docs commits, review accept, §5 rules, init steps (full list: `cli/README.md`). `cli/main.ts` loads every `cli/commands/<group>-<action>.ts` (action `*` takes the next word as its argument); `cli/command.ts` is the contract (no `node:` imports, so tests can load it) and its `Ctx` gives files, git/gh (`run`) and an `Io` for the async core readers; `cli/context.ts` is the real one. Output is Markdown for what a model reads, JSON otherwise (`--json`). The logic is pure in `core/`: git and gh output is handed in, the module decides. Tests drive commands with `tests/fake-ctx.ts` (scripted git output).
- **`hooks/`**: the `sdd` mod. A plugin has one hooks module and a module registers an event once without a matcher, so `register.ts` only composes two parts, each a `start*($)` called from the one `session.start` hook plus a `register*(on)` for its other hooks: `doctor.ts` (the `doctor_check` tool, `mcp__sdd__doctor_check`) and `board/register.ts`. `io.ts` puts the mods API behind core's `Io` (`strict` throws instead of returning null, so the board keeps its last good data). The board is the side panel: the session kind (main SDD session or task session), a live strip of what runs now (turn, tool, subagents, task worktrees and PRs), current spec with phase bar, next command and tasks, a Review card (the checks of `review:` in capabilities.yml, live while `/sdd:review` runs, then their `review.md` results, verdict and blockers from `parseReviewDetail`), a Ticket tab in a task session, all specs, a read-only configuration pane; `board/{model,view,svg,live}.ts` are pure (`live.ts` turns `turn.start`, `tool.call`, `agent.spawn` and `turn.complete` into lanes), `board/register.ts` holds hooks and `$` calls, `board/task-row.ts` is the Desktop `Client` module of a task row (the whole row is one press target; one task row open at a time). It opens at session start when `specs/` exists unless the `show_board` userConfig option is off, and polls `specs/` only once drawn. In a task worktree (`<spec-branch>--<EPIC>-T<n>`) it reads `specs/` from the spec branch's checkout; while drawn it asks `gh pr list` about task PRs at most once a minute. Mods need Claude Code 2.1.287+, not WSL, not `--safe-mode`; `doctor` falls back to a manual check there.
- **`agents/*.md`**: invoked via the Agent tool, never by the user. `spec-verifier` reads the diff once against the docs and returns JSON (per-AC status, non-goal violations, out-of-scope, drift, per-task completeness). `reviewer` gives the final READY/NOT READY verdict from the test and agent results `/sdd:review` hands over, checks the constitution, runs domain audits and writes `review.md`. Research agents (read-only, at most 40 lines each, written verbatim by the calling skill to `specs/<slug>/research/<file>`): `codebase-surveyor` (one per project), `history-analyst`, `docs-researcher`, `risk-analyst`; `/sdd:clarify` runs them in parallel by the spec's `**Size:**` (`references/research-brief.md`), each prompt from `sdd research brief <agent>`, `/sdd:plan` reads their notes. A note's first line `<!-- <agent> · <date> · <sha> · brief: <goal> -->` lets `sdd context` mark it stale (`core/research.ts`). `docs-researcher` has an explicit `tools:` list (no other MCP tools while it reads web pages; ToolSearch inside it finds only listed tools) naming each Context7 tool under `mcp__context7__`, `mcp__plugin_context7_context7__` and `mcp__claude_ai_Context7__` (a `tools:` entry cannot glob the server name, so a connector named by an ID is not reached); Bash patterns in an agent's `tools:` do not narrow Bash. `plan-reviewer` reviews the drafted plan in `/sdd:plan` (`mode: plan`) and spec, plan and tasks in `/sdd:tasks` (`mode: tasks`) (P1/P2/P3, at most 2 fix rounds).
- **`skills/doctor/`**: `SKILL.md` holds `check` (calls `doctor_check`, 7 read-only checks listed in `references/formats.md`, manual fallback). `references/init.md` (loaded only for `init`) is LLM-driven: detects projects and quality commands and writes the per-project artifacts. Its only `.claude/settings.json` edit adds sibling-repo paths to `permissions.additionalDirectories` (malformed JSON is never touched); no settings hooks are generated. `templates/` seeds `constitution.md.template`, `capabilities.yml.template`, `specs/template.md`, `sdd-check.yml.template`.
- **`core/`**: pure TypeScript, no mods API and no `node:` imports, used by the mod, the CLI, the tests, `actions/sdd-check/` and `scripts/check-capabilities.ts`. Each host reads files its own way: the mod and the action through the `Io` interface (`io.ts`), the CLI through its `Ctx`. CLI modules: `context.ts` (`sdd context`), `diff.ts`, `brief.ts`, `task-check.ts`, `review.ts`, `doc-edit.ts` (task graph, spec, AC ticks, review accept, §5 rule), `init.ts` (migration, settings, older spec template, workflow), `research.ts` (research briefs, note headers, stale notes), `evidence.ts` (review runs, reports, screenshots), `epic.ts`, `candidates.ts`, `report.ts`, helpers `glob.ts` and `markdown.ts`. `yaml.ts` (strict YAML subset), `capabilities.ts` (reads `capabilities.yml`, or the format-2 `capabilities.md`), `parse.ts` (spec/plan/tasks/review parsers), `features.ts` (what counts as a feature under `specs/`, `readFeatures`, `featureOfBranch`; one definition for doctor, board and CLI), `constitution.ts` (§2 command table), `config.ts` (`effectiveConfig`: set vs default values, for the board's Config pane and `sdd config`), `formats.ts` (constants, many read from the schema), `gather.ts` (reads a project into a `Snapshot` through `Io`), `check.ts` (the doctor rules on a `Snapshot`), `merges.ts` (whether a task branch written by an older version reached the SDD branch: task-branch base, worktree lookup, PR states; used by the board), plus the editors behind the CLI (`next.ts`, `tasks-edit.ts`, `yaml-edit.ts`, `config-edit.ts`). Import each name from the module that defines it; there are no re-exports.
- **`schemas/capabilities.schema.json`**: the **single source** of `capabilities.yml` keys, allowed values, defaults and patterns, published at the URL the file's `# yaml-language-server` line points at (pinned to the release tag). `formats.ts` reads a generated TS copy (`core/capabilities.schema.ts`, written by `scripts/gen-schema.sh`; a mod loads only code files).
- **`actions/sdd-check/`**: GitHub Action running `runChecks` in `ci` mode in other repos. `/sdd:doctor init` installs its workflow (`# sdd-workflow: <n>` is `WORKFLOW_VERSION`, `uses:` pinned to `v<version>`) and repairs every finding tagged `fix: 'init'`.

**Critical invariant:** artifacts are written under the *repo root* (Claude's cwd); templates are read from the *plugin root* (`${CLAUDE_PLUGIN_ROOT}`).

### Key concepts

- **Projects**: a unit with its own stack and commands, listed under `projects` in the target's `specs/capabilities.yml` (single app: `root`; monorepo: one per app/package; multi-repo feature: projects in sibling checkouts, `specs/` only in the spec repo). Constitution §2 has one command row per project; nothing assumes a frontend.
- **Size and research**: `/sdd:clarify` sets `**Size:** S|M|L` in `spec.md` (`sdd spec size`; XL → split the spec), runs the research agents for that size and asks for spec approval before `clarified`. `specs/<slug>/research/` holds `source.md` (the description pasted into `/sdd:spec`) and the agents' notes; `features.ts` reads only the four documents, so it never makes a folder a feature. `planning` in `capabilities.yml` turns research and plan review on or off and adds research agents.
- **Feature lookup and ids**: commands find the feature by the `**Branch:**` line of `spec.md` (naming is configurable). AC ids never change once written; a `/sdd:tasks` re-run keeps task ids and statuses.
- **Review runs**: `sdd review run` opens `specs/<slug>/review/run-<n>/`; the session writes each agent's report there verbatim, an extra check saves its screenshots next to its report, `sdd review collect` fetches what it left in a temp folder (`core/evidence.ts`). `review/.gitignore` keeps all but the reports out of git (`review.evidence: all` adds the last run's images). `review.md` links the evidence git keeps, names the rest as local paths, and `sdd task brief` hands the path to the implementer. The folder is left out of the feature diff and, before READY, of the docs commit.
- **Tasks**: `/sdd:tasks` writes one Epic of Jira-like tasks (`project`, `status`, `depends_on`, `acceptance` ids, `plan` refs, `scope`, `files`, `uses` / `provides` with backticked signatures as the interface between tasks, and `tests: none` on a task that changes no behaviour). Tasks refer to spec and plan instead of copying them; `sdd task brief` inlines the references into a brief per role. Independent tasks have separate `files`; shared code is an earlier task. No agents, models or TDD tags in tasks.
- **Epic and task ids**: `tasks.md` has `**Epic:** <LETTERS>` (`ULOG`, assigned once); a task's id is `<EPIC>-T<n>`. `/sdd:tasks` commits `specs/<slug>/` (`Epic:` trailer); `/sdd:implement` commits each finished task (`Task: <EPIC>-T<n>` trailer, always); `/sdd:review` commits the rest and opens the PR. Only the orchestrating session writes `tasks.md`.
- **Implement**: `/sdd:implement` (no argument = `all`) orchestrates in one working tree on the feature branch: each task goes to its `code` role, then its `tests` role; the session runs typecheck, lint, tests and `e2e` itself, sends defects back (`fix_rounds`), writes deviations into `plan.md` / `tasks.md` and makes one commit per task; agents never commit. After a NOT READY review the tasks named by a blocker are reopened and `sdd task brief` carries the blockers. A wave is up to `parallel` ready tasks with separate `files`, `code` an `agent:` and `tests` an `agent:` or `none`; a task with no `files` or touching a manifest, lockfile, tool config or migration runs alone (`core/next.ts`). There is no task isolation; an open task with `branch:` / `pr:` from an older version stops implement and review.
- **Configuration**: `specs/capabilities.yml` holds `planning` (research and plan review), `implementation` (`default` and `projects.<name>`, each with `code`: `skill:` / `agent:` / `command:` / `in-session` and `tests`: `skill:` / `agent:` / `command:` / `none`; `developer_tests`, `parallel`, `fix_rounds`), `actions` (`branch` / `commit` / `pr`; `null` → the session uses git and gh) and `review` (tests, publish, audit flow, extra `checks`). Keys and defaults: `references/capabilities.md`. `format: N` is `SDD_FORMAT` in `formats.ts` (now 4); raising it needs a migration in `skills/doctor/references/init.md`. The format-2 `capabilities.md` is still read with a migrate warning until the next major version.
- **The framework ships no implementer**: with nothing configured the session writes the code and tests itself; `/sdd:review` verifies against the ACs.
- **Constitution** (`specs/constitution.md`) is the only file written outside `specs/`'s feature folders, edited via `/sdd:constitution`. The target's root `CLAUDE.md` is user-owned and never read or written.
- **No fixed list of supported stacks**: `init` discovers how each project checks its code (scripts/tasks, CI + pre-commit, tool configs) and records the commands in constitution §2, for any language.

## Conventions

- **Conventional Commits** for commits and branches: `/sdd:spec feat user login` → `feat/user-login`. Type ∈ {feat, fix, chore, refactor, docs}.
- Command/agent references in docs use `/sdd:<command>`.
- **Deterministic steps go to the SDD CLI**: a skill that reads or edits SDD files in a fixed way (finding the feature, statuses, task order, briefs, diffs, trailers, config values) calls an `sdd` command instead of describing the edit in prose. The by-hand version of every command lives once in `references/manual.md`; a skill names that file once (exit 127), not a fallback per step.
- **Versioning** (only when the user asks; see Plugin development): a bump touches `plugins/<name>/.claude-plugin/plugin.json` (the only place a version is set; marketplace entries carry none), `CHANGELOG.md` and, for `sdd`, the README badge.
- **Tags and Releases exist only for `sdd` and come from CI, never by hand**: `.github/workflows/release.yml` runs `scripts/release.sh` on a push to `main` touching `plugins/sdd/.claude-plugin/plugin.json`: `git tag -a v<version>` + push when that version has no tag (`claude plugin tag` only makes `<name>--v<version>`), then a Release for every `sdd` tag without one, notes from the version's `CHANGELOG.md` section (`## [<ver>]`). Use `/plugin-release` for the bump and skip its tag step: a tag made on the feature branch points at a commit that is not on `main` after a squash merge, and CI then sees the tag and does not fix it. `scripts/release.sh --dry-run` shows what CI would do; re-run the workflow by hand (`workflow_dispatch`) to retry.

## Where to make a change

| Want to change… | Edit |
|---|---|
| What a slash command does | `skills/<name>/SKILL.md` |
| Text shared by several skills | `references/<file>.md` |
| An agent's behavior (research, plan review, verification) | `agents/<name>.md` (a new one also in the `agents` array of `plugin.json`) |
| A doctor readiness check | `core/check.ts` (+ `formats.ts`, a test in `plugins/sdd/tests/`, the row in `references/formats.md`); tag a finding `fix: 'init'` only when `init.md` repairs it |
| The GitHub Action other repos use | `actions/sdd-check/` (`action.yml`, `run.ts`), fixtures in `tests/fixtures/`, `skills/doctor/templates/sdd-check.yml.template` |
| How `/sdd:implement` runs: roles, waves, fix rounds, per-task commits | `skills/implement/SKILL.md`, `core/next.ts` (waves), `core/brief.ts` (role briefs), `core/task-check.ts` (changes of a hand-over), tests in `tests/cli*.test.ts`, the by-hand version in `references/manual.md`, `docs/src/content/docs/{,pl/}concepts/implementation.mdx` |
| An SDD CLI command (a deterministic read or edit of SDD files) | the logic in `core/`, `plugins/sdd/cli/commands/<group>-<action>.ts`, a test in `plugins/sdd/tests/cli*.test.ts` (with `fake-ctx.ts`) plus the contract list in `cli.test.ts`, its by-hand version in `references/manual.md`, the table in `plugins/sdd/cli/README.md` and `docs/src/content/docs/{,pl/}reference/cli.mdx` |
| What a skill reads first (feature, config subset, references to load, stops) | `core/context.ts` (`NEEDS` per skill), a test in `tests/cli-read.test.ts` |
| The `init` procedure | `skills/doctor/references/init.md` |
| Files seeded into target projects | `skills/doctor/templates/` |
| A `capabilities.yml` key or value | `schemas/capabilities.schema.json` (+ `core/capabilities.ts` / `check.ts` for rules a schema cannot express), then `scripts/gen-schema.sh`; `skills/doctor/templates/capabilities.yml.template`, the key table in `references/capabilities.md`; a migration in `init.md` when an old value changes |
| What the board panel shows or how it derives the next step | `hooks/board/{model,view,svg,live}.ts`, a test in `tests/board.test.ts`; `board/register.ts` holds only hooks and `$` calls |
| Which `specs/` folders count as features | `core/features.ts`, a test in `tests/doctor-check.test.ts` |
| How `specs/` files are parsed | `core/parse.ts`, a test in `tests/board.test.ts` |
| The documentation site | `docs/` (Astro Starlight, pages in `docs/src/content/docs/`, sidebar in `docs/astro.config.mjs`); `cd docs && npm run build`; deployed by `.github/workflows/docs.yml`. English is the root locale, Polish mirrors it in `docs/src/content/docs/pl/` (same file names; update both). `src/content/docs/` is the latest version; archived releases are snapshot folders (`2.0/`, `pl/2.0/`) made by `starlight-versions` when the slug is added to `versions` in `astro.config.mjs`; never edit a snapshot. `/changelog/` is generated from the root `CHANGELOG.md` by `starlight-changelogs` (`docs/src/content.config.ts`, English only; `docs/.npmrc` sets `legacy-peer-deps` because the plugin's peer range excludes Astro 7) |

<!-- BEGIN:plugin-dev -->
## Plugin development

Managed by `/plugin-setup`; re-run it to refresh this section instead of editing it here.

### Where things live

- One plugin, `plugins/sdd`, listed in the marketplace `.claude-plugin/marketplace.json` (`sdd` → `./plugins/sdd`). Its `renames` maps the former `sdd-board` to `sdd`; `renames` is append-only. `sdd` keeps `skills/`, `agents/`, `references/`, `hooks/`, `schemas/`, `bin/`, `cli/` and `tests/` at its root.
- Each manifest is `<plugin>/.claude-plugin/plugin.json`. Components sit at the plugin root, never inside `.claude-plugin/`.
- A new **plugin** is registered in `.claude-plugin/marketplace.json`; a new skill or agent inside an existing plugin is not.
- `plugins/sdd/.claude-plugin/plugin.json` sets an explicit `agents` array, which replaces the default `agents/` scan: a new agent file must be added to it or it never loads.
- Every manifest opens with `$schema`: `https://www.schemastore.org/claude-code-plugin-manifest.json` for a plugin, `https://www.schemastore.org/claude-code-marketplace.json` for the marketplace.

### After a change to a plugin

1. **Update the docs that list capabilities by hand:** `README.md` (plugins table, command/agent reference, File Structure), `plugins/sdd/README.md`, and the "What this repo is" and "Architecture" sections of this file.
2. **Run `/marketplace-creator audit`** and fix what it reports before committing.

### Versions

Plugins pin `version` in `plugin.json` (the marketplace entries carry none), so users stay on the cached copy until it changes; semver sizes are in `/plugin-release`.

**Never bump a version on your own.** Editing a skill or an agent is not a request to bump: change a `version` only when the user asks for it in this conversation, and then through `/plugin-release`, which proposes the size from the diff and writes nothing until the user agrees. A pull request that changed a plugin and left its version alone is caught by CI, not by a standing instruction.

### Releasing

Merging an `sdd` bump PR is the release (see Conventions). Never tag by hand.

Every version bump adds a `CHANGELOG.md` section, `## [<version> <plugin>] — <date>` (`## [<version>]` for the main plugin); `/plugin-release` drafts it from git history.

Changelog main plugin: sdd

### What runs on its own

Only `.github/workflows/release.yml` (tags and releases `sdd` on merge to `main`). The steps above happen because this file asks for them; `.github/workflows/plugin-checks.yml` fails a pull request with drift or a missing bump.
<!-- END:plugin-dev -->
