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
on the feature branch) the merge base, the changed, uncommitted and untracked files with their project
and task, the generated globs left out, and the `git diff` command that shows the patch. Every step
and every agent uses that definition; agents may run `sdd feature diff` themselves.

## Steps

### 1. Pre-flight and configuration

- Branch ≠ default branch. Run `sdd task reconcile --apply` (it records merged task branches and PRs;
  with no isolated task it reports nothing; exit `2` → go on, the next step says why).
- Then `sdd context review`: the feature, its acceptance criteria, `projects`, the `review` and
  `actions` configuration and the §2 commands. **STOP:** → stop with it ("Waiting for merge: …" while
  a task PR is open; a task not `review|done`); a feature list → show it and ask which one.

### 2. Verify — in parallel

Start everything that does not depend on another result **in one message** and wait for all of it:

- **Tests** (`tests: run`): for each project the diff touches, its `coverage` command from §2 (else
  `test`); independent projects together. Keep the result per project — counts, coverage, failing
  test names. `tests: skip` → "skipped".
- **`spec-verifier`** (Agent tool): the feature folder, the `sdd feature diff` output, the generated
  globs. Returns the JSON with AC status, non-goal violations, out-of-scope, drift and per-task status.
- **Extra checks and audit agents** from `review` that are `agent:<name>` — `review.checks` entries
  (e.g. a QA agent that runs the app and tests the functionality against the acceptance criteria)
  and `agent:` audit values (`review.default`, `review.projects`) for the touched projects. Brief each with the spec's AC, the touched
  projects, how to start the app (`dev` in §2) and the diff. A check returns
  `PASS | FAIL | SKIPPED` with findings. `skill:` entries are not run here: pass them to the reviewer.

### 3. Reviewer

Invoke `reviewer` (Agent tool) once with: the feature folder and `review.md` path, the
`sdd feature diff --by-project` output (changed files per project, with kind and stack from
`projects`), every result from step 2, and the skill audits to run (`skill:` values from `review`, or
`auto`), and the `## Accepted` list of the previous `review.md` (`sdd review show`) if there is one.
It checks the constitution's rules, runs the skill audits, writes `review.md` and returns
`{verdict, blockers, warnings}`; each blocker says whether the user may accept it.

**Accepting blockers.** `sdd review show` numbers the blockers. NOT READY and every blocker
`acceptable` (an out-of-scope change, a constitution rule, a non-critical audit finding) → ask once
with `AskUserQuestion`, listing them: "Fix them" (Recommended) / "Accept all and continue". Accepted →
`sdd review accept --all --reason "<the user's reason>"` (moves them to `## Accepted`, sets READY) and
go on as READY. Failing tests, unmet AC, non-goal violations, failed checks and critical
security/accessibility findings are never acceptable; the command refuses must-fix blockers.

### 4. Record the outcome

From the `spec-verifier` result, whatever the verdict:
- `sdd spec ac-tick <met ids> --untick <unmet ids>`.
- A task with unmet AC goes back: `sdd task status <ids> in-progress --reopen`; complete tasks stay `review`.

### 5. READY → publish

`sdd task status <complete ids> done` (the last one also sets spec and plan to `done`, so the commit
carries it). Then `sdd review show`: it adds the files to stage (uncommitted `specs/<slug>/`,
`review.md` and task files `/sdd:implement` did not commit), the files that are not the feature's, the
commit and PR titles and the PR body. Per `publish:`:

- `off` → stop; report the verdict and `review.md`.
- `ask` (default) → show the commit title (when something is left to commit), the PR title and the
  exact list of files to stage, via `AskUserQuestion` ("Commit and open PR" (Recommended),
  "Commit only", "Stop here"). Never stage anything else — never `git add -A` (it sweeps in untracked
  files such as `.env*`).

Commit what is left with `actions.commit` and open the PR with `actions.pr`
(`skill:` / `agent:` / `command:`). Unset → do it yourself: `git add -- <confirmed files>`,
`git commit` with the title and the trailer `Epic: <EPIC>` (nothing left → no commit), `gh pr create`
with the body from `sdd review show`. After `actions.commit` → `sdd git trailer Epic`.

**Several repositories:** confirm once for all, then commit and open a PR in every touched repo (the
spec repo's PR also carries `specs/<slug>/`) and add a "Related PRs" list to every PR body.

### 6. NOT READY

Do not commit or open a PR. List the blockers and, for each unmet acceptance criterion, the task to re-run
(`/sdd:implement T3`). Report briefly: verdict, blockers, `review.md` path.

## Constraints

- Never commit the review outcome or open a PR on NOT READY, or without the user's confirmation when
  `publish: ask`. Fixes after NOT READY are new commits with the same `Task:` trailer.
- Never `git add -A` / `git add .`: stage the confirmed list only.
- Run each check once; do not loop them. Verification agents never flag the generated globs.
