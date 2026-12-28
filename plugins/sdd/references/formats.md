# SDD artifact formats and the 7 doctor checks

Read this when running the `/sdd:doctor check` fallback (the `mcp__sdd__doctor_check` tool is not
available) or when a step needs to know what an artifact must contain. The same rules are code in
the plugin (`schemas/capabilities.schema.json`, `core/formats.ts`, `core/check.ts`, `core/features.ts`); the tests and `scripts/check-capabilities.ts` keep them aligned.

Headings are matched on their text, ignoring numbers and emoji (`## 2. Run/build commands` is
"Run/build"). Status per check: `pass` ✅ / `warn` ⚠️ / `fail` ❌.

| # | Check | fail | warn |
|---|-------|------|------|
| 1 | `specs/constitution.md` | missing | a section missing (Tech stack, Run/build, Conventions, WHAT NOT TO DO); no commands table; a project row without a `test` command; a mention of `specs/capabilities.md` once the `.yml` exists |
| 2 | `specs/template.md` | missing | a section missing (Summary, User stories, Acceptance criteria, Edge cases, Non-goals, Decisions, Open questions); no `**Size:**` line; acceptance criteria without "verified by"; a never-filled "Testing guidelines" (`init` repairs these); a placeholder missing (`{{feature_title}}`, `{{feature_slug}}`, `{{type}}`); no `**Branch:**` line |
| 3 | `specs/capabilities.yml` | missing; a YAML syntax error (with its line) | a legacy `specs/capabilities.md` (still read; `init` migrates it); `format` missing or lower than the plugin writes; an unknown key at any level (the old `ui:` included); a key of the wrong shape (`projects`, `review.checks`, `planning.agents` and `generated` are lists, the sections and `*.projects` mappings); a project without `name`; a value outside [capabilities.md](capabilities.md); `implementation.isolation`, `merge` or `commit` (no longer read); a single value instead of `code:` / `tests:` under `implementation.default` or `.projects.<project>`; a `*.projects` key that is not a listed project; a project in capabilities but not in constitution §2 or the reverse; a `skill:` / `agent:` value that is not installed (looked up in `.claude`, `~/.claude` and installed plugins; built-in ones are not scanned; skipped when the plugin registry cannot be read); a plugin of such a value that `enabledPlugins` (user, project, local settings) does not enable, or enables only for the user while the project's settings list other plugins; implementation, actions and review all at their defaults (run `/sdd:capabilities`); `review.ci` unset, or `on` without `.github/workflows/sdd-check.yml` (or an older `# sdd-workflow:` version). `init` repairs the legacy file, `format`, single values, `isolation`, `merge`, `commit`, `review.ci` and the workflow |
| 4 | Git + gh | no `.git` | dirty tree (uncommitted SDD setup files and `tasks.md` alone do not count); `gh` not on PATH or `gh auth status` fails (both only while `actions.pr` is unset) |
| 5 | Tooling | | a project path that does not exist; the first executable of a §2 command or of a `command:` value in capabilities not resolvable (`which`, or `node_modules/.bin`, or a repo-local wrapper) |
| 6 | Sibling repositories | `.claude/settings.json` is malformed JSON | a `repo: true` project not checked out; its path missing from `permissions.additionalDirectories` |
| 7 | Feature specs (`specs/<slug>/`) | `spec.md` missing or without `**Branch:**`; a branch shared by two specs; `**Status:**` outside draft / clarified / planned / in-progress / done; duplicate AC ids; an unfinished `tasks.md` in the old yaml-list format (`init` converts it; a finished one is not judged); `plan.md` status outside draft / tasks-ready / in-progress / done; a task without `project`, `acceptance` or with a status outside draft / in-progress / review / done; a task `project` not in `projects`; `acceptance` ids not in the spec; `depends_on` pointing nowhere; a dependency cycle; an `**Epic:**` id that is not 2-8 capital letters (`ULOG`; an older `ULOG-7f3a` stays valid) or is used by two specs | plan sections empty; a task without `scope` or `files`; an AC served by no task; `review.md` without a READY / NOT READY verdict; no `**Epic:**` line (`init` assigns one); a task `tests:` other than `none`; an open task with `branch:` or `pr:` left by an older version |

In CI (the `sdd-check` action) checks 4–6 are reported as "not checked in CI". Every finding the doctor can repair carries `fix: "init"`.

Verdict: `READY` (no warn / fail) · `PARTIAL` (warns, or 1–2 fails) · `NOT_READY` (3+ fails).

## Feature folder

`specs/<slug>/` holds the four documents (`spec.md`, `plan.md`, `tasks.md`, `review.md`; any one makes
it a feature) and, optionally, `research/`: `source.md` (the description pasted into `/sdd:spec`) and
the research notes (`codebase-<project>.md`, `history.md`, `docs.md`, `risks.md`, see
[research-brief.md](research-brief.md)), and `review/`: one `run-<n>/` per `/sdd:review`, with every
agent's report (`<agent>.md`; an extra check `<agent>/report.md` next to its screenshots). Its `.gitignore`
keeps all but the reports out of git (`review.evidence`). The checks above read only the documents.

## `specs/capabilities.yml`

YAML, validated by `schemas/capabilities.schema.json`; keys, values and defaults in
[capabilities.md](capabilities.md). The reader takes a subset: mappings, lists, `[]` / `{}` of plain
values, quoted strings, `#` comments; no anchors, tags or multi-line strings. Quote globs (`"**/x"`) and names starting with `@` (`"@acme/web"`).

## Constitution §2

A table `| Project | Path | test | coverage | typecheck | lint | e2e | dev |`, one row per project
(`e2e` is optional). The column `dev` was `dev / ui-preview`; both names are read. Only the section's
first `Project` table counts; other tables are notes. Without one, a `Command | Invocation | Purpose`
or `Command | Purpose` list counts as project `root`.
