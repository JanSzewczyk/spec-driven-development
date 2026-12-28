# `specs/capabilities.yml`

Read this when a step reads `planning`, `implementation`, `actions` or `review`. A missing key means its default.
`/sdd:doctor init` writes `projects`; the rest is the user's. Only the format-2 `specs/capabilities.md`
exists → a skill stops with "Run `/sdd:doctor init`" (it migrates the file); the doctor and the board
still read it.

## Who does a step

`skill:<name>` · `agent:<name>` · `command:<shell>` · `in-session` · `none` (tests only)

| Value | Hand-over |
|---|---|
| `skill:<name>` | Skill tool, the input as the argument |
| `agent:<name>` | Agent tool with that `subagent_type`, the input as the prompt |
| `command:<shell>` | Bash, the input on stdin |
| `in-session` | the session does it itself |

## Keys

| Key | Values | Default | Effect |
|---|---|---|---|
| `format` | integer | written by init | format version; a lower one is migrated by `/sdd:doctor init` |
| `projects` | list of `name`, `kind`, `path`, `stack`, `repo` | written by init | the projects; `repo: true` marks a sibling repository |
| `planning.research` | `auto` · `off` | `auto` | `auto`: `/sdd:clarify` runs the research agents the spec's `**Size:**` calls for ([research-brief.md](research-brief.md)); `off`: none |
| `planning.review` | `auto` · `on` · `off` | `auto` | `plan-reviewer` in `/sdd:plan` (the plan) and `/sdd:tasks` (plan and tasks); `auto`: sizes `M` and `L` |
| `planning.agents` | list of `skill:<name>` / `agent:<name>` | `[]` | extra research agents `/sdd:clarify` runs with the built-in ones; each note goes to `research/<name>.md` |
| `implementation.default.code` | any value above | `in-session` | who writes the code of a task |
| `implementation.default.tests` | `skill:` · `agent:` · `command:` · `none` | `none` | who writes its tests; `none`: the code role writes them with the code |
| `implementation.projects.<project>.code` | any value above | `implementation.default.code` | who writes that project's code |
| `implementation.projects.<project>.tests` | `skill:` · `agent:` · `command:` · `none` | `implementation.default.tests` | who writes that project's tests; `none` turns the tester off |
| `implementation.developer_tests` | `none` · `basic` | `none` | with a tests role. `none`: the tester writes every new test, the code role only fixes tests it breaks. `basic`: the code role writes basic tests, the tester adds independent ones |
| `implementation.parallel` | integer ≥ 1 | `2` | independent tasks with separate files implemented at the same time; `1`: one at a time |
| `implementation.fix_rounds` | integer ≥ 0 | `2` | how often test defects go back to the code role before the run stops |
| `actions.branch` | `skill:` · `agent:` · `command:` | `null` | who creates the branch; `null`: the session with git |
| `actions.commit` | `skill:` · `agent:` · `command:` | `null` | who commits; `null`: the session with git |
| `actions.pr` | `skill:` · `agent:` · `command:` | `null` | who opens the PR; `null`: the session with `gh` |
| `review.tests` | `run` · `skip` | `run` | run the test suite in `/sdd:review` |
| `review.publish` | `ask` · `off` | `ask` | after READY: confirm, then commit and open the PR; `off`: neither |
| `review.default` | `auto` · `skill:<name>` · `agent:<name>` | `auto` | audit flow; `auto` picks the session's skills by stack |
| `review.projects.<project>` | `skill:<name>` · `agent:<name>` | `review.default` | audit flow for that project |
| `review.checks` | list of `skill:<name>` / `agent:<name>` | `[]` | run on every review; an agent returns `PASS` / `FAIL` / `SKIPPED`; a `FAIL` blocks READY until its findings are fixed, accepted where their severity allows, or shown to be pre-existing (follow-ups) |
| `review.evidence` | `reports` · `all` | `reports` | what of `specs/<slug>/review/` is committed: the agents' reports; `all`: also the images of the last run |
| `review.ci` | `on` · `off` | unset: init asks | whether `.github/workflows/sdd-check.yml` is wanted |
| `generated` | list of quoted globs | `[]` | files left out of every diff and never flagged |

A task with `tests: none` in `tasks.md` gets no tester. A format-3 value (`default: agent:x`) still
reads as `code:`; `/sdd:doctor init` rewrites it.
