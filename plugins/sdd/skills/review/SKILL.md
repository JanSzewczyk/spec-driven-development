---
name: review
description: Final audit against the spec, then commit and PR (SDD step 6). Run only when the user explicitly asks for it (types the command or asks to run this step); never start it on your own.
allowed-tools: "*"
argument-hint: "(none)"
---

# SDD Review

The **Review** phase of SDD: the only verification gate. It judges the implemented work against the
acceptance criteria and the project's rules, writes `review.md` with a READY / NOT READY verdict,
and — on READY — commits what is left and opens the PR. It never implements anything.

`sdd` is the SDD CLI (`sdd help`). Exit `2` → act on its `error`. Exit `127` (no Node.js 22.18+) →
read [manual.md](${CLAUDE_PLUGIN_ROOT}/references/manual.md) once and do every `sdd` step by hand.

## The feature diff

`sdd feature diff --by-project` prints it: per repository (the spec repo, and each sibling repository
on the feature branch) the merge base (with the default branch, or with the branch's `stack-parent`), the changed, uncommitted and untracked files with their project
and task, the generated globs left out, and the `git diff` command that shows the patch. Every step
and every agent uses that definition; agents may run `sdd feature diff` themselves.

## Steps

### 1. Pre-flight and configuration

On the default branch → stop. `sdd context review`: the feature, its acceptance criteria, `projects`,
the `review` and `actions` configuration and the §2 commands. **STOP:** → stop with it (a task not
`review|done`); a feature list → show it and ask which one.

### 2. Verify

`sdd review run` opens this run's folder, `specs/<slug>/review/run-<n>/`, and names each agent's report
file with its first line. Then note `git status --porcelain --untracked-files=all`. The checks share one
working tree, so they run in this order; each agent's prompt says: change no file of the repository (no
formatter, fixer or code generator), a check's evidence folder excepted.

1. **In one message**, and wait for all of it:
   - **Tests** (`tests: run`): for each project the diff touches, its `coverage` command from §2 (else
     `test`); independent projects together. Keep the result per project — counts, coverage, failing
     test names. `tests: skip` → "skipped".
   - **`spec-verifier`** (Agent tool): the feature folder, the `sdd feature diff` output, the generated
     globs. Returns the JSON with AC status, non-goal violations, out-of-scope, drift and per-task status.
   - **Audit agents** (`agent:` values of `review.default`, `review.projects`) for the touched projects.
     Tell them not to start the app.
2. **`e2e`** (§2, with `tests: run`), alone.
3. **Extra checks** (`review.checks` entries that are `agent:<name>`, e.g. a QA agent that runs the app
   and tests the functionality against the acceptance criteria), **one at a time**: each may start the
   app.

Brief each agent of steps 1 and 3 with the spec's AC, the touched projects and the diff; a check also
with how to start the app (`dev` in §2) and its evidence folder: "save every screenshot and other
evidence there, not in a temp folder, with names that say what they show (`menu-keyboard-375.png`), and
cite the file at each finding and flow; no secrets or personal data in them".

A check returns `PASS | FAIL | SKIPPED`, its findings, each with a severity (`critical`, `major` or
`minor`; "low" is minor) and, when it can tell, its cause (`file:line`) and whether it also happens at
the base commit (never by checking that out: the tree is shared), and `AC unmet: <ids>` or `AC unmet: none`. `skill:` entries are not run here: pass them to the reviewer.

**Save the reports.** As each agent returns, write its whole reply verbatim to its report file, under the
first line `sdd review run` gave (an agent that did not run gets no file). After the last one,
`sdd review collect`: it moves evidence left in a temp folder next to the report and lists what is
missing: tell the user, do not re-run the agent for it.

Run `git status` again: a file that was clean before and is changed now was rewritten by a run
(a dev server's generated types) → `git restore` it and say so.

### 3. Reviewer

Invoke `reviewer` (Agent tool) once with: the feature folder and `review.md` path, the
`sdd feature diff --by-project` output (changed files per project, with kind and stack from
`projects`), the test and `e2e` results, the paths of this run's reports (it reads them; do not repeat
them in the prompt), the skill audits to run, and the `## Accepted` and `## Follow-ups` lists of the
previous `review.md` (`sdd review show`) if there are any. It checks the constitution's rules, runs the
skill audits, writes `review.md` and returns `{verdict, blockers, follow_ups, warnings}`; each blocker
says whether the user may accept it.

**Skill audits**, per touched project by its flow (`review.projects.<project>`, else `review.default`):
`skill:` → that skill; `auto` → `auto`; `agent:` → none, the agent ran in step 2. `skill:` entries of
`review.checks` are always added. Nothing left → tell it "skill audits: none".

**Follow-ups.** A finding the reviewer shows to be older than the change goes to `## Follow-ups` and
does not block, whatever its severity. An unmet AC and a failing test always block.

**Accepting blockers.** Severity decides what the user may accept of the blockers. Never: a failing test, an unmet AC,
a non-goal violation, any critical finding, a major security or accessibility finding, a failed check
that rates no finding. Acceptable (from an audit or a check alike): out-of-scope changes, constitution
rule violations, other major findings and every minor one.

`sdd review show` numbers the blockers. NOT READY with acceptable ones → ask once with
`AskUserQuestion`, listing them: "Fix them" (Recommended) / "Accept them". Accepted →
`sdd review accept <numbers> --reason "<the user's reason>"` (`--all` when every blocker is
acceptable): it moves them to `## Accepted`, refuses must-fix ones and sets READY when none is left.

### 4. Record the outcome

Whatever the verdict:
- An AC is met only when `spec-verifier` says so and no extra check lists it as unmet:
  `sdd spec ac-tick <met ids> --untick <unmet ids>`.
- NOT READY: every task with an unmet AC, or named by a blocker that is left (`· T<n>`), goes back:
  `sdd task status <ids> in-progress --reopen`. The others stay `review`.

### 5. READY → publish

`sdd task status <complete ids> done` (the last one also sets spec and plan to `done`, so the commit
carries it). Then `sdd review show`: it adds the files to stage (uncommitted `specs/<slug>/`,
`review.md`, the reports of every run and task files `/sdd:implement` did not commit), the files that are not the feature's, the
commit and PR titles and the PR body. Per `publish:`:

- `off` → stop; report the verdict, the follow-ups and `review.md`.
- `ask` (default) → show the commit title (when something is left to commit), the PR title and the
  exact list of files to stage, via `AskUserQuestion` ("Commit and open PR" (Recommended),
  "Commit only", "Stop here"). Never stage anything else — never `git add -A` (it sweeps in untracked
  files such as `.env*`).

Commit what is left with `actions.commit` and open the PR with `actions.pr`
(`skill:` / `agent:` / `command:`). Unset → do it yourself: `git add -- <confirmed files>`,
`git commit` with the title and the trailer `Epic: <EPIC>` (nothing left → no commit), `gh pr create`
with the body from `sdd review show`. After `actions.commit` → `sdd git trailer Epic`.

**PR base:** `sdd review show` names a `PR base` for a stacked branch: open the PR against it
(`gh pr create --base <parent>`, or tell `actions.pr`), never against the default branch — the review
covered only what is above the parent. The parent is not on `origin` → say so and ask.

**Several repositories:** confirm once for all, then commit and open a PR in every touched repo (the
spec repo's PR also carries `specs/<slug>/`) and add a "Related PRs" list to every PR body.

Report the verdict, the commit and PR, and the follow-ups.

### 6. NOT READY

Do not commit or open a PR. List the blockers and the tasks that went back. Next: `/sdd:implement`
(it takes them, with their blockers), then `/sdd:review`; a blocker with no task is the user's to fix.
Report briefly: verdict, blockers, follow-ups, the paths of `review.md` and the run folder.

## Constraints

- Fixes after NOT READY are new commits with the same `Task:` trailer.
- Run each check once; do not loop them. Verification agents never flag the generated globs.
