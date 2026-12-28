# `init` procedure

Create or repair the per-project artifacts. Write under the **repo root** (cwd); read
templates from `${CLAUDE_PLUGIN_ROOT}/skills/doctor/templates/`. Print one status line per
artifact (created / skipped / merged). Never overwrite an existing `specs/constitution.md` or
`specs/template.md` (step 2 only adds to the template); never touch the root `CLAUDE.md`.

`sdd` is the SDD CLI (`sdd help`); it reads the templates and the plugin version itself. Exit `127`
(no Node.js 22.18+) → do its step by hand as written next to it.

## 0. Confirm roots and read the findings
`pwd`; verify the templates directory is readable, else stop — the plugin looks broken.

When `specs/` already exists, call `mcp__sdd__doctor_check` first (fallback: `sdd doctor check`, then SKILL.md). Every
finding with `fix: "init"` is repaired by the steps below; the others (`fix` absent) are the user's.
`init` is therefore also the **update** path: after a plugin upgrade it brings an older project to
the current artifact format.

## 1. Discover projects and tooling
Read the repository; do not match a fixed list. SDD works on **projects**: units with their own
stack and commands.

- **Single app** — one root manifest, no workspace config → one project, `root` (`.`).
- **Monorepo** — a workspace definition lists several (`nx.json`, `turbo.json`,
  `pnpm-workspace.yaml`, `workspaces`, `[tool.uv.workspace]`, Cargo/Go workspace,
  `settings.gradle(.kts)`, `melos.yaml` …); also manifests in sub-directories no workspace lists.
  One project per app/package with code SDD will change; skip pure config packages.
- **Several repositories** — list sibling git repos (`ls -d ../*/.git`) and ask which belong to
  this product (`AskUserQuestion`, multi-select; skip when none). Each chosen repo becomes a
  project (path relative, `../mobile-app`); this repo stays the spec repo — `specs/` lives only
  here. Tell the user the assumption: everyone checks the sibling repos out next to this one
  under the same names (paths are committed in `capabilities.yml` and §2).

Per project record: **name** (workspace project name, else directory), **kind** (web, backend,
mobile, desktop, library, e2e, infra …; ask only when unclear), **path**, **stack** (language,
framework, package manager), sibling repo or not.

Per project, inside its directory, find the **one canonical command** for **test**, **coverage**,
**typecheck** (or compile) and **lint**, plus **e2e** (the end-to-end suite) when it has one. These commands go into constitution §2 (the implementer and `/sdd:review` run them). Source, in priority order: declared scripts/tasks
(`package.json` scripts, `Makefile`/`justfile`, Gradle/Cargo/Go/dotnet tasks — prefer
`nx run <project>:lint` / `turbo run … --filter` in workspaces); CI and pre-commit config (what
merges are gated on); tool config files (`tsconfig.json`, `pyproject.toml` `[tool.*]`,
`biome.json`, `.golangci.yml` …); manifest + lockfile (language, package manager). Pick the tool
the project actually configures; no configured tool → leave the category empty (never invent a
linter). Confirm it is runnable (on `$PATH`, via the package manager, or a repo-local wrapper).

## 2. Seed constitution and spec template
- `mkdir -p specs`. Copy with `cp`, not Read + Write; use Edit for the fill-in.
- `specs/constitution.md` absent → `cp` [constitution.md.template](../templates/constitution.md.template), then Edit the §2 table:
  one row per project (`Project`, `Path`, `test`, `coverage`, `typecheck`, `lint`, `e2e`,
  `dev` (starts the app locally) if declared), each command runnable from this repo's root (`cd apps/api && uv
  run pytest`); remove the example rows; empty cell when nothing found. Present → leave untouched.
- `specs/template.md` absent → `cp` [specs/template.md](../templates/specs/template.md) verbatim. Present →
  `sdd init template` (adds only what this version needs; report what it added and removed).
- Legacy renames, only when the new path is absent: `specs/_constitution.md` →
  `specs/constitution.md`, `specs/_template.md` → `specs/template.md`. `.claude/capabilities.md` is
  migrated like `specs/capabilities.md` (step 3).

## 3. `specs/capabilities.yml`
`projects` is regenerated every run; every other key is the user's and stays as written, comments
included. Keys and values: [capabilities.md](${CLAUDE_PLUGIN_ROOT}/references/capabilities.md).
`<version>` below is `version` in `${CLAUDE_PLUGIN_ROOT}/.claude-plugin/plugin.json`.

- **New file** → `cp` [capabilities.yml.template](../templates/capabilities.yml.template), replace
  `{{sdd_version}}` with `<version>`, then write `projects`.
- **`projects`** → one entry per project from step 1: `name`, `kind`, `path` (`.` for the root),
  `stack`, and `repo: true` for a sibling repository. Replace only this key's block.
- **Existing file** → `sdd config migrate`: adds a missing top-level key from the template in the
  template's order, applies the format-4 changes (below), raises `format` (never lowers it) and points the
  `$schema` comment at `v<version>`; it reports what it moved, added and dropped. By hand: the same,
  raising `format` only after this run's migrations (steps 3 and 5).
- **Migration from `specs/capabilities.md`** (format 2, only when the `.yml` is absent) →
  `sdd config migrate`: it starts from the template and moves every value the user set, reports what
  it moved and dropped, and names the files to delete. By hand, the mapping:

  | Format 2 | Format 4 |
  |---|---|
  | `## Projects` (or `Stack profile`) line `- **<name>** — <kind> · <path> · <stack>`, `(repo)` | `projects` entry, `repo: true` |
  | `## Implementation` `default:` / `<project>:` | `implementation.default.code` / `implementation.projects.<project>.code` |
  | `isolation:`, `merge:`, `parallel:` | dropped; for `worktree` tell the user tasks now run on the feature branch |
  | `commit: task` / `commit: off` | dropped; for `off` tell the user tasks are now committed one by one |
  | `## Actions` `<key>:` (empty → `null`) | `actions.<key>` |
  | `## Review` `tests` / `publish` / `default` / `ci`; `<project>:`; `checks: a, b` | `review.*`; `review.projects.<project>`; `review.checks: [a, b]` |
  | `## Generated / out-of-band paths` list | `generated`, each glob in double quotes |
  | `Specialist agents`, `Skills`, routing tables, `ui:` | dropped; name them in the report |

  Show the new file, then delete `specs/capabilities.md` (and `.claude/capabilities.md` if present).
- **Format-3 → 4** → a single value of `implementation.default` or
  `implementation.projects.<project>` moves under `code:`; drop `implementation.isolation`, `.merge`
  and `.commit` (same notes as above); new `implementation` keys are not written: a missing one means
  its default. A task in
  `tasks.md` that is not `review|done` and has `branch:` or `pr:`: tell the user its work is on that
  branch and must be merged before `/sdd:implement`. Testers are set with
  `/sdd:capabilities implementation`.
- Do not set `review.ci` here (step 6).

Quoting: wrap a key or value in double quotes when it starts with `@ * & ! % | > [ { "` or a backtick,
or contains `: ` or ` #` (npm scopes: `name: "@acme/web"`, `"@acme/web": in-session`); globs always.

Idempotency: a second run with no other change writes an identical file. Two-space indentation.

## 4. Sibling repositories only
Only when projects live in sibling repositories (without this Claude cannot edit files there);
otherwise do not touch `.claude/settings.json`. `sdd init settings` makes the one edit (paths from the
`repo: true` projects; malformed JSON → it refuses, tell the user what it says). By hand:

1. Read `<repo root>/.claude/settings.json`; missing or empty → start from
   `{ "$schema": "https://json.schemastore.org/claude-code-settings" }`.
2. Malformed JSON → **stop, write nothing**, tell the user: "`.claude/settings.json` is malformed
   JSON — refusing to touch it. Fix it and re-run `/sdd:doctor init`."
3. Ensure `permissions.additionalDirectories` (array) exists; append each sibling path
   (`../mobile-app`) not yet listed. Never remove or reorder entries; leave every other key as is.
4. Write with 2-space indent and a trailing newline.

## 5. Existing specs

**Old `tasks.md`.** A finding about the yaml-list format (`- id: T1.1` in ```` ```yaml ```` blocks, unfinished
items): rewrite that file in the shape of step 4 of `/sdd:tasks` (`${CLAUDE_PLUGIN_ROOT}/skills/tasks/SKILL.md`):
one `### T<n>:` per item with its title, files and status (`done` stays `done`, anything else `draft`),
`project` from `projects`, `acceptance` with the spec's AC ids its old text serves, and the old text as
`scope`. Show the diff and ask before going on. A finished one is left as it is.

**Epic ids.** Each `specs/*/tasks.md` with `### T<n>:` tasks and no `**Epic:**` line gets one: `sdd epic suggest <slug>` (capital
letters from the slug, unique across specs, as in step 3 of `/sdd:tasks`), inserted under the
`**Spec:** … **Plan:** …` line. Leave everything else in the file as it is. Mention in the report that old commits carry no
`Task:` trailers.

## 6. CI workflow
Ask with `AskUserQuestion`, unless `review.ci` is already `on` or `off`, whether to add the
`sdd-check` GitHub workflow: it runs the same rules as `check` on every pull request, on pushes to the
default branch and weekly, and prints a short report of what is missing and what to repair with
`/sdd:doctor init`. Options: "PR, push and weekly (Recommended)", "Pull requests only", "No".

- Yes → `sdd init workflow` (`--pr-only` for "Pull requests only"), then `sdd config set review.ci on`.
  It writes `.github/workflows/sdd-check.yml` from the template pinned to `<version>`; an existing
  file keeps the user's trigger choice — show the diff (`git diff`) after replacing one. By hand:
  `mkdir -p .github/workflows`, `cp` [sdd-check.yml.template](../templates/sdd-check.yml.template),
  replace `{{sdd_version}}` with `<version>`, for "Pull requests only" delete the `push:` and
  `schedule:` blocks.
- No → `sdd config set review.ci off`; write no workflow.

The workflow is the only file `init` writes outside `specs/` and `.claude/`.

## 7. Re-check
Run `check` (the `mcp__sdd__doctor_check` tool, else `sdd doctor check`, else the fallback in SKILL.md) and show the report.
Every `fix: "init"` finding must be gone; list the ones that remain with what the user has to do.
