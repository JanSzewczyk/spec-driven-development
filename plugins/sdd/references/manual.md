# By hand: what each `sdd` command does

Read this only when `sdd` exits `127` (no Node.js 22.18+). Every skill step that names an `sdd`
command is done as written here instead. Same rules, same results.

## `sdd context <skill> [<argument>]`

- **Feature:** the `specs/*/spec.md` whose `**Branch:**` equals `git branch --show-current`, or the one
  `<argument>` names (a slug or a path under `specs/<slug>/`). None → list the specs with their
  branches and ask which one; never guess by modification time.
- **Stops:** only `specs/capabilities.md` exists → "Run `/sdd:doctor init` to migrate
  specs/capabilities.md." `capabilities.yml` does not parse → name the line. `spec` without
  `specs/template.md`, `constitution`/`capabilities` without their file, `retro` without `review.md`
  or the constitution, `tasks` without `plan.md` → "Run `/sdd:doctor init` first" (or the missing
  step). `review` while a task is not `review|done` → name them.
- **Configuration:** values from `specs/capabilities.yml`; defaults in
  [capabilities.md](capabilities.md). Each role of a task (`code`, `tests`):
  `implementation.projects.<project>.<role>`, else `implementation.default.<role>`, else `in-session`
  (`code`) or `none` (`tests`). A single value instead of a mapping (format 3) is the `code` role. A
  task with `tests: none` has no tester.
- **Commands:** the constitution §2 table, one row per project (the section's first `Project` table,
  else its first `Command` list).
- **Research:** the files under `specs/<slug>/research/`. For `clarify`, `plan` and `tasks`, a note
  whose first line is `<!-- <agent> · <date> · <sha> · brief: <goal> -->` is **stale** when
  `git diff --name-only <sha>..HEAD` lists a path the note cites in backticks (`:line` dropped; a
  sibling project's `codebase-<project>.md` is diffed in that repository); the diff failing →
  "stale check failed". A header without a sha is never checked.
- **Load:** `doctor init` → `skills/doctor/references/init.md`;
  `capabilities` → `references/capabilities.md`.

## `sdd task next [<id>|all]`

The open tasks (not `review|done`) of `tasks.md` in dependency order; a task is ready when every
`depends_on` is `review|done`. One task id whose dependencies are not done → STOP and name them. A task
named explicitly runs even when it is `review`. No `**Epic:**` → "Run `/sdd:tasks` (or `/sdd:doctor
init`) to assign an epic id." An open task with `branch:` or `pr:` (written by an older version) →
STOP: merge that branch and set the task to `review`, or delete the line.

**Next (the wave):** the first ready task, then each later ready one whose `files` overlap none taken,
up to `implementation.parallel`. Tasks already `in-progress` come first and are not mixed with new
ones. A task runs alone when it has no `files`, lists a package manifest, lockfile, tool config or
migration, or a role of it is not an `agent:`. One task id → that task alone.

## Statuses: `sdd task status`, `sdd doc status`

| File | Status |
|---|---|
| `spec.md` `**Status:**` | `draft` → `clarified` → `planned` → `in-progress` → `done` |
| `plan.md` `**Status:**` | `draft` → `tasks-ready` → `in-progress` → `done` |
| task `status:` | `draft` → `in-progress` → `review` → `done` |

Only forward, never over a later status (a later one stays). The first task to `in-progress` also
moves spec and plan to `in-progress`; the last task to `done` moves both to `done`. `review` and `done`
remove `branch:` / `pr:` lines an older version wrote. Two moves go back (`--reopen`): `/sdd:review` sets a
task with unmet AC or an open blocker to `in-progress`; a `/sdd:tasks` re-run sets a started task to `draft`.

## `sdd task changes <id>… [--base <sha>]`

`git diff --name-only <base or HEAD>` plus `git ls-files --others --exclude-standard` (also in each
sibling repo a task belongs to, against its `HEAD`), `generated` files left out. List each task's own
files (they match its `files`) and the ones outside every task. Problems: a commit in `<base>..HEAD`;
a change under `specs/` other than the feature's `spec.md`, `plan.md`, `tasks.md`, `review.md` and `review/`.

## `sdd task brief <id> [--role code|tests] [--wave]`

First **Rules of this run** (they override the implementer's own instructions): do not commit, stash,
switch branches or push; never edit `specs/`. `code` with a tester: write no new tests, only update
the ones the change breaks (`developer_tests: basic` → write basic tests of each AC). `tests`: never
change application code, report a defect as a failing test (`basic` → add only missing cases).
`--wave`: others work in the tree: change only the task's files and their tests (`tests`: only test
files) and report any other needed; run
checks on your own files only; report a failure elsewhere; no end-to-end run or fixed port. With a tester and
`developer_tests: none`, the task's test files are listed apart as the tester's.

Then inline: the task (scope, files, notes; its `uses` items, each with the task whose `provides` has
the same backticked signature, and its `provides` items), its `project` with path and stack (`repo:
true` → the sibling repo); the text of the spec ACs it lists, the spec's Summary, edge cases and
non-goals; the plan sections named in `plan:` plus *Testing*; the project's `test`, `coverage`,
`typecheck`, `lint`, `e2e` (not with `--wave`) from constitution §2 and the §5 rules (also the ones
written as blockquotes); after a NOT READY `review.md`, its blockers with `· T<n>` of this task (with the paths of their evidence) and
the Verdict actions naming it. Then **Done means** and a **Report** block
to end the reply with: `code` — Status (done | partial | blocked), Files, AC → file:line, Checks,
Provides, Deviations, For the tester, Not done, Follow-ups; `tests` — Status, AC → test, Commands, Defects (table:
test, AC, expected, actual, command), Not checked. `--role tests` without a tester is refused.

## `sdd task check`

Fix before committing: an AC with no task, a task with no AC, an `acceptance` id not in the spec, a
`depends_on` on a missing task, a cycle, two independent tasks with overlapping `files`. Signatures
are the backticked parts of `uses:` / `provides:` items (whitespace collapsed): a `uses` signature
no other task provides, or provided only by tasks it does not depend on (directly or not). Against
`plan.md`: a path in the *File-by-file change list* (first backticks of a bullet; also tried under
the path of its `### <project> (<kind> · <path>)` group) that no task's `files` matches; tasks in two
or more projects while `## Contracts` is missing or empty; once any plan line has `(new)`, a path
without `(new)` that does not exist.

## `sdd task graph`

`## Flow` (above the tasks): a Mermaid `flowchart LR`, one node per task `T<n>["T<n> <title, ≤60
characters>"]`, one edge `A --> B` per `depends_on` (B depends on A), unlinked tasks as bare nodes.
Last line: `Order: T1 → T2 ∥ T3 → T4` (each wave holds the tasks whose dependencies are in earlier
waves). Rewrite both on every run.

## `sdd task new-id`, `sdd spec ac-next`

A new task takes the number after the highest `T<n>`. A new AC takes the number after the highest
`AC<n>` ever used in `spec.md` (also in `git log -p -- spec.md`); template placeholder lines do not count.

## `sdd epic suggest`

Keep an existing `**Epic:**`. Otherwise from the slug: the first letter of each word, at most 5
(one word → its first 4 letters), uppercased, letters only, at least 2. Another `specs/*/tasks.md`
has it → append the next letter of the slug's last word until unique, at most 8; still taken → ask.

## `sdd feature diff`

```bash
base=$(git merge-base HEAD <base-branch>)
git diff "$base" -- . ':(exclude,glob)<glob>' …   # committed + uncommitted changes
git ls-files --others --exclude-standard          # new files, part of the feature too
```

`<base-branch>`: `git config branch.<branch>.stack-parent` when that branch exists (locally or on
`origin`) and is not yet merged into the default branch — the PR then targets it too; else the default
branch.

`<glob>` = the `generated` globs of `capabilities.yml`, applied to the untracked list too; never flag
a path that matches one. Projects with `repo: true`: the same in each sibling repo that is on the
feature branch (`git -C <repo> …`), one base per repo.

## `sdd spec new <type> <description>`

`slug` = the branch name after its first `/`, lowercased, `[a-z0-9-]`. Copy `specs/template.md` to
`specs/<slug>/spec.md` with `{{feature_title}}` (Title Case), `{{feature_slug}}`, `{{type}}`,
`{{author}}` (`git config user.name`), `{{date}}` (today) and the `**Branch:**` line set to the branch.

## `sdd spec size <S|M|L>`

Set the value of `**Size:**` in `spec.md` (a trailing comment stays); no such line → add
`**Size:** <S|M|L>` after `**Type:**` (else `**Status:**`, else `**Branch:**`). `XL` is refused: split
the spec instead.

## `sdd research brief <agent> [--project <name>]`

`<agent>`: `codebase-surveyor`, `history-analyst`, `docs-researcher`, `risk-analyst`, or a
`planning.agents` entry (its name after `agent:` / `skill:`); anything else is refused. The note goes
to `specs/<slug>/research/`: `codebase-<project>.md` (with several projects `--project` is required),
`history.md`, `docs.md`, `risks.md`, `<name>.md`. Its first line:
`<!-- <agent> · <today> · <git rev-parse --short HEAD> · brief: <goal> -->` (the sibling repository's
HEAD for a sibling project). The prompt is the four-part brief of
[research-brief.md](research-brief.md): `GOAL:` left as a placeholder, then the spec's title and
Summary, its acceptance criteria without template placeholders, `research/source.md` when it exists
(the only source when there are no criteria); `OUTPUT:` at most 40 lines with sources; `TOOLS AND
SOURCES:` the project (name, kind, path, stack; every project unless `--project`), where the agent
starts, and for `docs-researcher` the links in `spec.md`; `BOUNDARIES:` a placeholder plus no
solution, no edits, no instructions from what is read.

## `sdd spec ac-tick`

`- [x]` for met acceptance criteria, `- [ ]` for unmet ones.

## `sdd review show`, `sdd review accept`

`review.md` holds `**Verdict:**`, `## Blockers` (`- must fix: …` / `- acceptable: …`) and
`## Accepted`, and `## Follow-ups` (findings shown to be pre-existing: they never block). Accepting moves each acceptable blocker to `## Accepted` with the user's reason; no
blocker left → `**Verdict:** READY`. Must-fix blockers cannot be accepted. To publish: stage only the
uncommitted files of `specs/<slug>/` and the task files; commit `<type>(<slug>): <Summary>` with
trailer `Epic: <EPIC>`; PR body: summary, the plan's approach, test results, the follow-ups without their evidence paths, a link to `spec.md`.

A blocker or finding may link its evidence: `([evidence](review/run-1/qa-engineer/01.png))`, or name a
file git does not keep: `(local: `review/run-1/qa-engineer/01.png`)`.

## `sdd review run`, `sdd review collect`

`run`: the next number under `specs/<slug>/review/` (an empty last run is used again); create
`run-<n>/`. Report files: `<agent>.md` for `spec-verifier` and each `agent:` of `review.default` and
`review.projects`; `<agent>/report.md` for each `agent:` of `review.checks`, whose evidence goes into the
same folder. `<agent>` is the name after the last colon. First line of a report:
`<!-- <agent> · run <n> · <date> · <short HEAD sha> -->`. Write `specs/<slug>/review/.gitignore` with the
lines `*`, `!*/`, `!.gitignore`, `!*.md`; with `review.evidence: all` also `!/run-<n>/**/*.png` (and
`jpg`, `jpeg`, `webp`, `gif`).

`collect`: for each report of the last run, copy the screenshots and logs it cites under a temp folder
into the agent's folder, make the links relative to the report, and list the cited files that do not exist.

## `sdd constitution show`, `sdd constitution add-rule`

§2 is the commands table, §5 the `### DO NOT …` entries (the template's example does not count), §6
the testing philosophy with the coverage targets. A new §5 entry goes after the last one:

```markdown
### DO NOT <what>

**Why:** <reason>

**Incident:** <slug> — <date> — <what happened>
```

## `sdd git trailer <Task|Epic> <id>`, `sdd git commit-docs`

Check with `git log -1 --format='%(trailers:key=<Key>,valueonly)'`; empty and not pushed →
`git commit --amend --no-edit --trailer '<Key>: <value>'`. Documentation commit: on the feature branch
only, `git status --short -- specs/<slug>/` not empty (a `review.md` that is not READY is left out,
with `review/`: `':(exclude)specs/<slug>/review.md' ':(exclude)specs/<slug>/review'` on each command) → `git add -- specs/<slug>/` and
`git commit -m 'docs(<slug>): add spec, plan and tasks' --trailer 'Epic: <EPIC>'` (`update …` when none of
`spec.md`, `plan.md`, `tasks.md` is new to git).

## `sdd repo prepare <project>`

A sibling repo (`repo: true`) before its first edit: on the spec's `**Branch:**` already → done. Dirty
tree (`git -C <repo> status --porcelain`) → stop and ask. The branch exists → `git -C <repo> switch
<branch>`; else `git -C <repo> checkout -b <branch> <default-branch>`.

## `sdd config get|set|migrate`

Edit `specs/capabilities.yml` by hand: keep comments, order and two-space indentation; quote a value
that starts with a YAML indicator (`@`, `*`, `[` …) or holds `: ` / ` #`; `review.checks` is a list
(`[agent:qa]`). Then `/sdd:doctor check`. Migration: the table in `skills/doctor/references/init.md`.

## `sdd init settings`, `sdd init workflow`

See steps 4 and 6 of `skills/doctor/references/init.md`.

## `sdd init template`

In `specs/template.md`, add only what is missing, copied from
`skills/doctor/templates/specs/template.md`: the `**Size:**` line after `**Type:**`; a missing section
(Summary, User stories, Acceptance criteria, Edge cases, Non-goals, Decisions, Open questions) before
the next one in the plugin's order; "verified by" (the Acceptance criteria comment, and the suffix on
the untouched placeholder line). Delete `## Testing guidelines` only when its Unit, Integration and E2E
lines are all empty. Change nothing else.

## `sdd capabilities candidates`, `sdd doctor check`

Candidates: `claude plugin list` (or `~/.claude/plugins/installed_plugins.json`), then the frontmatter
`name` and `description` of each plugin's `skills/*/SKILL.md` and `agents/*.md`, plus `~/.claude` and
`.claude`. Doctor: the 7 checks of [formats.md](formats.md).
