import { expect, test } from 'claude-code/testing'
import { fakeCtx } from './fake-ctx.ts'
import { globToRegExp, matchesGlob, fileList } from '../core/glob.ts'
import { findSection, numberedSection, rulesOf, sections } from '../core/markdown.ts'
import { skillContext, renderContext } from '../core/context.ts'
import type { ContextInput } from '../core/context.ts'
import { defaultBranchOf, parseNameStatus, projectOf, repoDiff } from '../core/diff.ts'
import { buildBrief } from '../core/brief.ts'
import { parseCapabilities } from '../core/capabilities.ts'
import { checkTaskChanges, checkTasks } from '../core/task-check.ts'
import { suggestEpic } from '../core/epic.ts'
import { nextAcId, porcelainPaths, publishPlan, renderReview } from '../core/review.ts'
import { acceptBlockers } from '../core/doc-edit.ts'
import { parseReviewDetail, parseTasks } from '../core/parse.ts'
import { enabledPlugins, frontmatter, installedFromRegistry } from '../core/candidates.ts'
import { renderReport } from '../core/report.ts'
import { command as context } from '../cli/commands/context-skill.ts'
import { command as featureDiff } from '../cli/commands/feature-diff.ts'
import { command as taskBrief } from '../cli/commands/task-brief.ts'
import { command as taskCheck } from '../cli/commands/task-check.ts'
import { command as taskChanges } from '../cli/commands/task-changes.ts'
import { command as newId } from '../cli/commands/task-new-id.ts'
import { command as acNext } from '../cli/commands/spec-ac-next.ts'
import { command as reviewShow } from '../cli/commands/review-show.ts'
import { command as constitutionShow } from '../cli/commands/constitution-show.ts'
import { command as epicSuggest } from '../cli/commands/epic-suggest.ts'
import { command as candidates } from '../cli/commands/capabilities-candidates.ts'
import { command as doctorCheck } from '../cli/commands/doctor-check.ts'
import { command as researchBriefCmd } from '../cli/commands/research-brief.ts'
import { citedPaths, parseNoteHeader, staleNotes } from '../core/research.ts'

const SPEC = `# Feature: User login
**Branch:** feat/user-login
**Status:** planned
**Type:** feat

## Summary (business)

Users sign in with email and password. Sessions last a day.

## Acceptance criteria

- [x] AC1: valid credentials → session cookie
- [ ] AC2: wrong password → 401 and no cookie
- [ ] AC4: locked account → 423

## Edge cases

- concurrent logins from two devices

## Non-goals (out of scope)

- social login
`
const PLAN = `# Plan: User login
**Status:** tasks-ready

## High-level approach
A POST /login endpoint and a form.

## Contracts
POST /login {email, password} → 200 | 401 | 423

## File-by-file change list
### api (backend · apps/api)
- \`apps/api/login.py\` — endpoint
### web (app · apps/web)
- \`apps/web/login.tsx\` — form

## Testing
pytest for the API, vitest for the form.

## Risks & mitigations
- **Risk** brute force
`
const TASKS = `# Tasks: User login
**Epic:** ULOG

### T1: API endpoint
project: api
status: in-progress
depends_on: []
acceptance: AC1, AC2
plan: Contracts, File-by-file change list › api
scope:
- add POST /login
files: apps/api/**

### T2: Form
project: web
status: draft
depends_on: [T1]
acceptance: AC2
files: apps/web/login.tsx

Order: T1 → T2
`
const CAPS = `format: 4
projects:
  - name: web
    path: apps/web
    stack: Next.js
  - name: api
    path: apps/api
    stack: FastAPI

implementation:
  default:
    code: in-session
    tests: none

actions:
  commit: skill:git-workflow:create-commit

review:
  tests: run

generated:
  - "**/*.lock"
`
const CONSTITUTION = `# Constitution

## 2. Run/build commands

| Project | Path | test | coverage | typecheck | lint | dev |
|---|---|---|---|---|---|---|
| web | \`apps/web\` | \`pnpm test\` | | \`pnpm tsc\` | | \`pnpm dev\` |
| api | \`apps/api\` | \`cd apps/api && uv run pytest\` | \`cd apps/api && uv run pytest --cov\` | | \`ruff check\` | |

## 5. WHAT NOT TO DO ⛔

### Example template for new entries

> ### DO NOT x

### DO NOT store passwords in plain text

**Why:** a leak exposes every user.

---

## 6. Testing philosophy

- **Coverage targets:** unit > 70%
`
const REVIEW = `# Review
**Verdict:** NOT READY

## Spec compliance
2/3 AC met — AC4 has no test

## Tests
- api: 12 passed — pass

## Blockers
- must fix: AC4 has no test — spec-verifier · ULOG-T1
- acceptable: changed README — out of scope · none

## Accepted
`
const files = () => ({
  'specs/capabilities.yml': CAPS,
  'specs/constitution.md': CONSTITUTION,
  'specs/template.md': '# Feature: {{feature_title}}',
  'specs/user-login/spec.md': SPEC,
  'specs/user-login/plan.md': PLAN,
  'specs/user-login/tasks.md': TASKS,
  'specs/user-login/review.md': REVIEW,
  'specs/billing/spec.md': '# Feature: Billing\n**Branch:** feat/billing\n**Status:** draft\n',
  'specs/billing/tasks.md': '# Tasks\n**Epic:** BILL\n',
})

// ---------- glob and markdown ----------

test('globs: ** crosses folders, * stays in one, bare names match at any depth', () => {
  expect(matchesGlob('apps/api/x/login.py', 'apps/api/**')).toBe(true)
  expect(matchesGlob('apps/api/login.py', 'apps/*.py')).toBe(false)
  expect(matchesGlob('a/b/pnpm-lock.yaml', '**/pnpm-lock.yaml')).toBe(true)
  expect(matchesGlob('pnpm-lock.yaml', '**/pnpm-lock.yaml')).toBe(true)
  expect(matchesGlob('src/x.snap', '*.snap')).toBe(true)
  expect(matchesGlob('apps/web/login.tsx', 'apps/web')).toBe(true)
  expect(matchesGlob('a.ts', '{a,b}.ts')).toBe(true)
  expect(globToRegExp('a/**/b').test('a/b')).toBe(true)
  expect(fileList('`a.ts`, src/b/**  c')).toEqual(['a.ts', 'src/b/**', 'c'])
})

test('markdown sections, numbered sections and §5 rules without the example', () => {
  expect(findSection(SPEC, 'Summary', 2)!.body).toContain('Users sign in')
  expect(numberedSection(CONSTITUTION, 6)!.body).toContain('Coverage targets')
  expect(rulesOf(CONSTITUTION)).toEqual([{ title: 'DO NOT store passwords in plain text', body: '**Why:** a leak exposes every user.' }])
  expect(sections('# A\n```\n# not\n```\n## B\nx').map((s) => s.title)).toEqual(['A', 'B'])
})

// ---------- context ----------

const ctxInput = (over: Partial<ContextInput> = {}): ContextInput => ({
  skill: 'review',
  arg: '',
  branch: 'feat/user-login',
  features: [{ slug: 'user-login', spec: SPEC, plan: PLAN, tasks: TASKS, review: REVIEW }],
  capabilities: CAPS,
  legacyCapabilities: null,
  constitution: CONSTITUTION,
  template: true,
  pluginRoot: '/p',
  ...over,
})

test('context: review stops while a task is not review or done', () => {
  const r = skillContext(ctxInput())
  if ('error' in r) throw new Error(r.error)
  expect(r.stop).toContain('T1 (in-progress)')
  expect(renderContext(r)).toContain('**STOP:**')
})

test('context: plan gets the feature, criteria, projects and §2 commands', () => {
  const r = skillContext(ctxInput({ skill: 'plan' }))
  if ('error' in r) throw new Error(r.error)
  expect(r.stop).toBe(undefined)
  expect(r.feature!.criteria!.map((a) => a.id)).toEqual(['AC1', 'AC2', 'AC4'])
  expect(r.feature!.summary).toContain('Users sign in')
  expect(r.commands.map((c) => c.project)).toEqual(['web', 'api'])
  const text = renderContext(r)
  expect(text).toContain('- [x] AC1: valid credentials')
  expect(text).toContain('epic ULOG')
  expect(text).toContain('plan.md exists (status ')
  expect(r.config['planning.review']!.value).toBe('auto')
})

test('context: implement carries the wave and who writes code and tests', () => {
  const caps = CAPS.replace('    code: in-session\n    tests: none', '    code: agent:dev\n    tests: agent:qa')
  const r = skillContext(ctxInput({ skill: 'implement', capabilities: caps }))
  if ('error' in r) throw new Error(r.error)
  expect(r.next!.tasks.map((t) => [t.id, t.code, t.tests])).toEqual([['T1', 'agent:dev', 'agent:qa'], ['T2', 'agent:dev', 'agent:qa']])
  expect(r.next!.wave).toEqual(['T1'])
  expect(r.load).toEqual([])
  const text = renderContext(r)
  expect(text).toContain('developer_tests none · parallel 2 · fix_rounds 2')
  expect(text).toContain('**Next:** T1')
  expect(text).toContain('tests `agent:qa`')
})

test('context: stops for legacy capabilities, a missing feature, template and review', () => {
  const legacy = skillContext(ctxInput({ capabilities: null, legacyCapabilities: '# x' }))
  expect(!('error' in legacy) && legacy.stop).toContain('/sdd:doctor init')
  const none = skillContext(ctxInput({ skill: 'clarify', branch: 'main' }))
  expect(!('error' in none) && none.features).toEqual([{ slug: 'user-login', branch: 'feat/user-login' }])
  const spec = skillContext(ctxInput({ skill: 'spec', template: false }))
  expect(!('error' in spec) && spec.stop).toContain('template.md')
  const retro = skillContext(ctxInput({ skill: 'retro', features: [{ slug: 'user-login', spec: SPEC, plan: PLAN, tasks: TASKS, review: null }] }))
  expect(!('error' in retro) && retro.stop).toContain('/sdd:review')
  const named = skillContext(ctxInput({ skill: 'clarify', branch: 'main', arg: 'specs/user-login/spec.md' }))
  expect(!('error' in named) && named.feature?.slug).toBe('user-login')
  expect('error' in skillContext(ctxInput({ skill: 'deploy' }))).toBe(true)
})

test('context command prints Markdown, doctor init loads init.md', () => {
  const r = context.run(fakeCtx(files()), ['tasks'], {}) as any
  expect(r.ok).toBe(true)
  expect(r.text).toContain('actions.commit: `skill:git-workflow:create-commit`')
  const d = context.run(fakeCtx(files()), ['doctor', 'init'], {}) as any
  expect(d.data.load).toEqual(['/plugin/skills/doctor/references/init.md'])
})

test('context: clarify loads the research brief; size and research files show', () => {
  const f: Record<string, string> = { ...files(), 'specs/user-login/research/risks.md': '# Risks', 'specs/user-login/research/source.md': 'pasted' }
  f['specs/user-login/spec.md'] = SPEC.replace('**Type:** feat\n', '**Type:** feat\n**Size:** L\n')
  const r = context.run(fakeCtx(f), ['clarify'], {}) as any
  expect(r.data.load).toEqual(['/plugin/references/research-brief.md'])
  expect(r.data.feature.size).toBe('L')
  expect(r.text).toContain('· size L')
  expect(r.text).toContain('**Research:** `specs/user-login/research/risks.md`, `specs/user-login/research/source.md`')
  const plan = context.run(fakeCtx(files()), ['plan'], {}) as any
  expect(plan.data.feature.research).toEqual([])
  expect(plan.text).not.toContain('**Research:**')
})

test('context: a note whose cited files changed since its sha is stale; old headers are never checked', () => {
  const f: Record<string, string> = {
    ...files(),
    'specs/user-login/research/codebase-api.md': '<!-- codebase-surveyor · 2026-12-01 · abc1234 · brief: where login lives -->\n## codebase · api\n- handler (`apps/api/login.py:12`), helper `apps/api/auth/` (`def456a`)\n',
    'specs/user-login/research/history.md': '<!-- history-analyst · 2026-12-01 · brief: past login changes -->\n- `apps/api/login.py` changed in `abc1234`\n',
    'specs/user-login/research/risks.md': '<!-- risk-analyst · 2026-12-01 · 0000000 · brief: risks -->\n- `apps/web/login.tsx`\n',
    'specs/user-login/research/docs.md': '<!-- docs-researcher · 2026-12-01 · abc1234 · brief: fastapi -->\n- `apps/web/README.md`\n',
  }
  const calls: string[] = []
  const runs = {
    'git diff --name-only abc1234..HEAD': { stdout: 'apps/api/login.py\napps/api/auth/token.py\n' },
    'git diff --name-only 0000000..HEAD': { exitCode: 128, stderr: 'fatal: bad revision' },
  }
  const r = context.run(fakeCtx(f, 'feat/user-login', runs, { calls }), ['plan'], {}) as any
  expect(r.text).toContain('`specs/user-login/research/codebase-api.md` (stale: 2 cited files changed since abc1234)')
  expect(r.text).toContain('`specs/user-login/research/risks.md` (stale check failed: 0000000 is not in the history)')
  expect(r.text).toContain('`specs/user-login/research/history.md`,')
  expect(r.text).toContain('`specs/user-login/research/docs.md`,')
  expect(r.text).toContain('Stale research notes: re-run the agent')
  expect(calls.filter((c) => c.startsWith('git diff')).length).toBe(2)
  const impl = context.run(fakeCtx(f, 'feat/user-login', runs, { calls: [] }), ['review'], {}) as any
  expect(impl.data.feature?.stale).toBe(undefined)
})

test('research notes: header, cited paths, staleness', () => {
  expect(parseNoteHeader('<!-- risk-analyst · 2026-12-01 · abc1234 · brief: what · breaks -->\n')).toEqual({ agent: 'risk-analyst', date: '2026-12-01', sha: 'abc1234', goal: 'what · breaks' })
  expect(parseNoteHeader('<!-- risk-analyst · 2026-12-01 · brief: x -->')?.sha).toBe(null)
  expect(parseNoteHeader('# no header')).toBe(null)
  expect(citedPaths('`src/a.ts:10-20` `abc1234` `npm run test` `README.md` `x`')).toEqual(['src/a.ts', 'README.md'])
  expect(staleNotes([{ path: 'n.md', text: '<!-- a · d · abc1234 · brief: g -->\n`../web/src/x.ts:4` `src/y.ts`', cwd: '../web' }], (sha, cwd) => (cwd === '../web' ? ['src/x.ts', 'src/y.ts'] : []))).toEqual([{ path: 'n.md', sha: 'abc1234', changed: ['../web/src/x.ts', 'src/y.ts'] }])
  expect(staleNotes([{ path: 'n.md', text: '<!-- a · d · abc1234 · brief: g -->\n`../web/src/x.ts`' }], () => ['src/x.ts'])).toEqual([])
})

test('research brief: AC, project, file and header; surveyor needs --project; unknown agent refused', () => {
  const runs = { 'git rev-parse --short HEAD': { stdout: 'abc1234\n' } }
  const no = researchBriefCmd.run(fakeCtx(files(), 'feat/user-login', runs), ['codebase-surveyor'], {}) as any
  expect(no.ok).toBe(false)
  expect(no.code).toBe(2)
  expect(no.error).toContain('--project <web | api>')
  const r = researchBriefCmd.run(fakeCtx(files(), 'feat/user-login', runs), ['codebase-surveyor'], { project: 'api' }) as any
  expect(r.ok).toBe(true)
  expect(r.data.file).toBe('specs/user-login/research/codebase-api.md')
  expect(r.data.subagent).toBe('sdd:codebase-surveyor')
  expect(r.data.header).toMatch(/^<!-- codebase-surveyor · \d{4}-\d{2}-\d{2} · abc1234 · brief: <GOAL> -->$/)
  expect(r.text).toContain('GOAL: <the one question')
  expect(r.text).toContain('  Feature: User login — Users sign in with email and password. Sessions last a day.')
  expect(r.text).toContain('  - AC2: wrong password → 401 and no cookie')
  expect(r.text).toContain('  Project: api (apps/api · FastAPI)')
  expect(r.text).not.toContain('Project: web')
  expect(r.text).toContain('at most 40 lines')
  expect(r.text).toContain('BOUNDARIES: <directories in and out of scope>. Do not propose a solution.')
  const h = researchBriefCmd.run(fakeCtx(files(), 'feat/user-login', runs), ['history-analyst'], {}) as any
  expect(h.data.file).toBe('specs/user-login/research/history.md')
  expect(h.text).toContain('Project: web')
  expect(h.text).toContain('Project: api')
  const bad = researchBriefCmd.run(fakeCtx(files(), 'feat/user-login', runs), ['security-scout'], {}) as any
  expect(bad.code).toBe(2)
  expect(bad.error).toContain('not a research agent')
  expect((researchBriefCmd.run(fakeCtx(files(), 'feat/user-login', runs), [], {}) as any).code).toBe(1)
  expect((researchBriefCmd.run(fakeCtx(files(), 'feat/user-login', runs), ['risk-analyst'], { project: 'nope' }) as any).code).toBe(2)
})

test('research brief: a draft points at source.md; docs lists spec links; planning.agents entries are known', () => {
  const f: Record<string, string> = {
    ...files(),
    'specs/capabilities.yml': CAPS + 'planning:\n  agents: [agent:security-scout, agent:testing:qa-engineer, skill:sec:audit]\n',
    'specs/billing/spec.md': '# Feature: Billing\n**Branch:** feat/billing\n**Status:** draft\n\n## Summary\n\nInvoices. API: [spec](docs/openapi.yml), see https://stripe.com/docs/api\n\n## Acceptance criteria\n\n- [ ] AC1: given input X → produces output Y — verified by <test>\n',
    'specs/billing/research/source.md': 'pasted',
  }
  const d = researchBriefCmd.run(fakeCtx(f, 'feat/billing'), ['docs-researcher'], {}) as any
  expect(d.ok).toBe(true)
  expect(d.text).toContain('The spec is a draft; the description: `specs/billing/research/source.md`')
  expect(d.text).not.toContain('AC1')
  expect(d.text).toContain('Reference sources linked from spec.md: docs/openapi.yml, https://stripe.com/docs/api')
  expect(d.data.header).toContain('docs-researcher · ')
  expect(d.data.header).not.toContain('undefined')
  const x = researchBriefCmd.run(fakeCtx(f, 'feat/billing'), ['security-scout'], {}) as any
  expect(x.ok).toBe(true)
  expect(x.data.file).toBe('specs/billing/research/security-scout.md')
  expect(x.data.subagent).toBe('security-scout')
  const q = researchBriefCmd.run(fakeCtx(f, 'feat/billing'), ['testing:qa-engineer'], {}) as any
  expect(q.data.subagent).toBe('testing:qa-engineer')
  expect(q.data.file).toBe('specs/billing/research/qa-engineer.md')
  expect((researchBriefCmd.run(fakeCtx(f, 'feat/billing'), ['qa-engineer'], {}) as any).data.subagent).toBe('testing:qa-engineer')
  const s = researchBriefCmd.run(fakeCtx(f, 'feat/billing'), ['skill:sec:audit'], {}) as any
  expect(s.data.skill).toBe('sec:audit')
  expect(s.text).toContain('Skill tool, skill `sec:audit`')
  expect(s.data.file).toBe('specs/billing/research/audit.md')
})

// ---------- diff ----------

test('diff: default branch, name-status, project and task per file, generated left out', () => {
  expect(defaultBranchOf('origin/main\n', () => false)).toBe('main')
  expect(defaultBranchOf(null, (b) => b === 'master')).toBe('master')
  expect(parseNameStatus('M\ta.ts\nR100\told.ts\tnew.ts\n')).toEqual([['M', 'a.ts'], ['R', 'new.ts']])
  const caps = parseCapabilities(CAPS)
  expect(projectOf('apps/api/x.py', caps.projects)).toBe('api')
  const d = repoDiff({ name: 'spec repo', path: '.', base: 'abc123', defaultBranch: 'main', nameStatus: 'M\tapps/api/login.py\nM\tuv.lock\n', untracked: 'apps/web/login.tsx\n' }, ['**/*.lock'], caps.projects, parseTasks(TASKS))
  expect(d.files).toEqual([
    { path: 'apps/api/login.py', status: 'M', project: 'api', tasks: ['T1'] },
    { path: 'apps/web/login.tsx', status: '?', project: 'web', tasks: ['T2'] },
  ])
  expect(d.excluded).toBe(1)
  expect(d.diff).toBe("git diff abc123 -- . ':(exclude,glob)**/*.lock'")
})

test('feature diff command runs git and groups by project', () => {
  const runs = {
    'git symbolic-ref --short --quiet refs/remotes/origin/HEAD': { stdout: 'origin/main\n' },
    'git rev-parse --verify --quiet origin/main': { stdout: 'x' },
    'git merge-base HEAD origin/main': { stdout: 'abc123\n' },
    'git diff --name-status -M abc123': { stdout: 'M\tapps/api/login.py\n' },
    'git ls-files --others --exclude-standard': { stdout: '' },
  }
  const r = featureDiff.run(fakeCtx(files(), 'feat/user-login', runs), [], { 'by-project': true }) as any
  expect(r.ok).toBe(true)
  expect(r.text).toContain('### api\n- apps/api/login.py · modified · T1')
})

// ---------- brief ----------

test('brief inlines AC texts, named plan sections, Testing, §2 checks and §5 rules', () => {
  const r = buildBrief({ id: 'ULOG-T1', slug: 'user-login', epic: 'ULOG', specBranch: 'feat/user-login', spec: SPEC, plan: PLAN, tasks: TASKS, constitution: CONSTITUTION, caps: parseCapabilities(CAPS), worktree: null })
  if (!r.ok) throw new Error(r.error)
  expect(r.text).toContain('- AC2: wrong password → 401 and no cookie')
  expect(r.text).toContain('## Plan: Contracts\nPOST /login')
  expect(r.text).toContain('## Plan: File-by-file change list › api (backend · apps/api)')
  expect(r.text).not.toContain('login.tsx')
  expect(r.text).toContain('## Plan: Testing')
  expect(r.text).toContain('- coverage: `cd apps/api && uv run pytest --cov`')
  expect(r.text).toContain('### DO NOT store passwords in plain text')
  expect(r.text).not.toContain('Before anything')
  expect(buildBrief({ id: 'T9', slug: 'user-login', epic: 'ULOG', specBranch: 'b', spec: SPEC, plan: null, tasks: TASKS, constitution: null, caps: null }).ok).toBe(false)
})

const AGENTS = 'format: 4\nimplementation:\n  default:\n    code: agent:dev\n    tests: agent:qa\n'
const roleBrief = (role: 'code' | 'tests', caps: string | null, tasks = TASKS, wave = false) =>
  buildBrief({ id: 'T1', slug: 'user-login', epic: 'ULOG', specBranch: 'feat/user-login', spec: SPEC, plan: PLAN, tasks, constitution: CONSTITUTION, caps: caps === null ? null : parseCapabilities(caps), role, wave })

test('brief per role: run rules, who writes the tests, and the report block', () => {
  const code = roleBrief('code', AGENTS)
  if (!code.ok) throw new Error(code.error)
  expect(code.data).toMatchObject({ role: 'code', agent: 'agent:dev', tester: true })
  expect(code.text).toContain('## Rules of this run (they override your own instructions)')
  expect(code.text).toContain('Do not commit')
  expect(code.text).toContain('Write no new tests')
  expect(code.text).toContain('For the tester')
  expect(code.text).not.toContain('Other agents work in this working tree')
  const basic = roleBrief('code', AGENTS + '  developer_tests: basic\n')
  expect(basic.ok && basic.text).toContain('basic tests')
  const alone = roleBrief('code', null)
  expect(alone.ok && alone.text).not.toContain('Write no new tests')
  const tests = roleBrief('tests', AGENTS)
  if (!tests.ok) throw new Error(tests.error)
  expect(tests.data).toMatchObject({ role: 'tests', agent: 'agent:qa' })
  expect(tests.text).toContain('Never change application code')
  expect(tests.text).toContain('Defects')
  const wave = roleBrief('code', AGENTS, TASKS, true)
  expect(wave.ok && wave.text).toContain('Other agents work in this working tree')
  expect(wave.ok && wave.text).toContain('and the test files that belong to them')
  const waveTests = roleBrief('tests', AGENTS, TASKS, true)
  expect(waveTests.ok && waveTests.text).toContain('write only the test files of your task')
})

test('brief: --role tests needs a tester; `tests: none` turns it off for one task', () => {
  expect(roleBrief('tests', null)).toMatchObject({ ok: false })
  const none = TASKS.replace('depends_on: []', 'depends_on: []\ntests: none')
  const r = roleBrief('tests', AGENTS, none)
  expect(!r.ok && r.error).toContain('has no tester')
  const code = roleBrief('code', AGENTS, none)
  expect(code.ok && code.text).not.toContain('has a test')
  expect(code.ok && code.text).not.toContain('Write no new tests')
})

test('task brief command', () => {
  const r = taskBrief.run(fakeCtx(files()), ['T2'], {}) as any
  expect(r.ok && r.data.fullId).toBe('ULOG-T2')
  expect(r.text).toContain('# ULOG-T2: Form')
})

// ---------- task checks ----------

test('checkTasks: uncovered and unknown AC, missing dependency, cycle, overlapping files', () => {
  const tasks = TASKS.replace('acceptance: AC2\nfiles: apps/web/login.tsx', 'acceptance: AC9\nfiles: apps/api/x.py').replace('depends_on: [T1]', 'depends_on: []')
  const kinds = checkTasks(SPEC, tasks).map((p) => p.kind)
  expect(kinds).toEqual(['uncovered-ac', 'unknown-ac', 'overlap'])
  const cyc = checkTasks(SPEC, TASKS.replace('depends_on: []', 'depends_on: [T2, T7]'))
  expect(cyc.map((p) => p.kind)).toEqual(['uncovered-ac', 'missing-dependency', 'cycle'])
  expect(checkTasks(SPEC.replace('- [ ] AC4: locked account → 423\n', ''), TASKS)).toEqual([])
})

test('checkTasks: uses without provides, planned file with no task, no contract, missing path', () => {
  const sig = '`POST /login {email, password} → 200 | 401 | 423`'
  const tasks = TASKS.replace('files: apps/api/**', `files: apps/api/**\nprovides:\n- ${sig} — the endpoint`).replace('files: apps/web/login.tsx', `files: apps/web/login.tsx\nuses: ${sig}`)
  const parsed = parseTasks(tasks)
  expect(parsed[0].provides).toEqual([`${sig} — the endpoint`])
  expect(parsed[1].uses).toEqual([sig])
  expect(checkTasks(SPEC, tasks, { plan: PLAN }).map((p) => p.kind)).toEqual(['uncovered-ac'])
  const wrong = checkTasks(SPEC, tasks.replace('uses: `POST /login {email, password}', 'uses: `POST /login {email}'), { plan: PLAN })
  expect(wrong.map((p) => p.kind)).toEqual(['uncovered-ac', 'unmatched-uses'])
  const noDep = checkTasks(SPEC, tasks.replace('depends_on: [T1]', 'depends_on: []'), { plan: PLAN })
  expect(noDep.find((p) => p.kind === 'unmatched-uses')?.text).toContain('add a depends_on')
  const plan = PLAN.replace('- `apps/web/login.tsx` — form', '- `apps/web/login.tsx` — form\n- `apps/web/session.ts` (new) — store')
  const withPlan = checkTasks(SPEC, tasks, { plan, exists: (p) => p === 'apps/api/login.py' })
  expect(withPlan.map((p) => p.kind)).toEqual(['uncovered-ac', 'plan-file-uncovered', 'missing-path'])
  expect(withPlan[2].text).toContain('apps/web/login.tsx')
  // without any (new) marker the paths are not checked: plans written before the marker
  expect(checkTasks(SPEC, tasks, { plan: PLAN, exists: () => false }).map((p) => p.kind)).toEqual(['uncovered-ac'])
  const noContract = checkTasks(SPEC, tasks, { plan: PLAN.replace('## Contracts\nPOST /login {email, password} → 200 | 401 | 423\n', '') })
  expect(noContract.map((p) => p.kind)).toEqual(['uncovered-ac', 'no-contract'])
})

test('brief lists what the task uses and provides', () => {
  const sig = '`POST /login {email, password} → 200 | 401 | 423`'
  const tasks = TASKS.replace('files: apps/api/**', `files: apps/api/**\nprovides:\n- ${sig}`).replace('files: apps/web/login.tsx', `files: apps/web/login.tsx\nuses: ${sig}`)
  const r = buildBrief({ id: 'T2', slug: 'user-login', epic: 'ULOG', specBranch: 'feat/user-login', spec: SPEC, plan: PLAN, tasks, constitution: null, caps: null })
  if (!r.ok) throw new Error(r.error)
  expect(r.text).toContain(`## Uses (from earlier tasks, these exact signatures)\n- ${sig} — provided by ULOG-T1`)
  const t1 = buildBrief({ id: 'T1', slug: 'user-login', epic: 'ULOG', specBranch: 'feat/user-login', spec: SPEC, plan: PLAN, tasks, constitution: null, caps: null })
  if (!t1.ok) throw new Error(t1.error)
  expect(t1.text).toContain(`## Provides (later tasks rely on these exact signatures)\n- ${sig}`)
})

test('checkTaskChanges: files outside the task, other specs/ files and an implementer commit', () => {
  const base = { slug: 'user-login', tasks: [{ id: 'T1', files: ['apps/api/**'] }, { id: 'T2', files: ['apps/web/login.tsx'] }], commits: [] as string[], generated: ['**/*.lock'] }
  const ok = checkTaskChanges({ ...base, files: ['apps/api/a.py', 'apps/web/login.tsx', 'specs/user-login/tasks.md', 'uv.lock'] })
  expect(ok).toEqual({ ok: true, problems: [], tasks: [{ id: 'T1', files: ['apps/api/a.py'] }, { id: 'T2', files: ['apps/web/login.tsx'] }], outside: [] })
  const bad = checkTaskChanges({ ...base, commits: ['abc feat: y'], files: ['specs/other/tasks.md', 'apps/web/session.ts'] })
  expect(bad.ok).toBe(false)
  expect(bad.outside).toEqual(['apps/web/session.ts'])
  expect(bad.problems.join('\n')).toContain('specs/other/tasks.md')
  expect(bad.problems.join('\n')).toContain('abc feat: y')
})

test('task check, changes and new-id commands', () => {
  const c = taskCheck.run(fakeCtx(files()), [], {}) as any
  expect(c.data.problems.map((p: any) => p.kind)).toEqual(['uncovered-ac'])
  const runs = {
    'git diff --name-only abc': { stdout: 'apps/api/a.py\nspecs/user-login/tasks.md\n' },
    'git ls-files --others --exclude-standard': { stdout: 'apps/web/new.ts\n' },
    'git log --format=%h %s abc..HEAD': { stdout: '' },
  }
  const ch = taskChanges.run(fakeCtx(files(), 'feat/user-login', runs), ['T1'], { base: 'abc' }) as any
  expect(ch.data.tasks).toEqual([{ id: 'T1', files: ['apps/api/a.py'] }])
  expect(ch.data.outside).toEqual(['apps/web/new.ts'])
  expect((taskChanges.run(fakeCtx(files()), [], {}) as any).ok).toBe(false)
  expect((newId.run(fakeCtx(files()), [], {}) as any).data.id).toBe('T3')
})

// ---------- spec, review, constitution, epic ----------

test('ac-next skips ids in the spec and its history, not placeholders', () => {
  expect(nextAcId(SPEC, '')).toBe('AC5')
  expect(nextAcId(SPEC, '-- [ ] AC7: dropped')).toBe('AC8')
  expect(nextAcId('- [ ] AC1: given input X → produces output Y\n- [ ] AC2: ...', '')).toBe('AC1')
  const r = acNext.run(fakeCtx(files(), 'feat/user-login', { 'git log -p --format= -- specs/user-login/spec.md': { stdout: '-- [ ] AC6: old' } }), [], {}) as any
  expect(r.data.id).toBe('AC7')
})

test('review show reads blockers; READY adds the publish plan', () => {
  const r = reviewShow.run(fakeCtx(files()), [], {}) as any
  expect(r.data.verdict).toBe('NOT READY')
  expect(r.text).toContain('1. must fix: AC4 has no test')
  expect(r.data.publish).toBe(null)
  const ready = { ...files(), 'specs/user-login/review.md': REVIEW.replace('NOT READY', 'READY') }
  const st = ' M specs/user-login/tasks.md\n M apps/api/login.py\n M README.md\n?? .env\n'
  const p = reviewShow.run(fakeCtx(ready, 'feat/user-login', { 'git status --porcelain --untracked-files=all': { stdout: st } }), [], {}) as any
  expect(p.data.publish.stage).toEqual(['specs/user-login/tasks.md', 'apps/api/login.py'])
  expect(p.data.publish.other).toEqual(['README.md', '.env'])
  expect(p.data.publish.commitTitle).toBe('feat(user-login): users sign in with email and password')
  expect(p.data.publish.trailer).toBe('Epic: ULOG')
})

test('follow-ups: parsed with their markup, never blockers, shown, kept by accept and put in the PR body', () => {
  const line = 'major: the `<nav>` has no name (`src/nav.tsx:4`) (local: `review/run-1/qa/01.png`) — qa · pre-existing: src/nav.tsx is not in the diff'
  const review = `# Review\n**Verdict:** NOT READY\n\n## Follow-ups\n<!-- one line each -->\n- ${line}\n- <severity>: <finding> (\`file:line\`) — <check> · pre-existing: <how>\n\n## Blockers\n- acceptable: restyle — spec-verifier · none\n`
  const d = parseReviewDetail(review)
  expect(d.followUps).toEqual([line])
  expect(d.blockers.length).toBe(1)
  expect(parseReviewDetail('## Follow-ups\n- none\n').followUps).toEqual([])
  const accepted = acceptBlockers(review, 'all', 'fine')
  if (!accepted.ok) throw new Error(accepted.error)
  expect(accepted.ready).toBe(true)
  expect(parseReviewDetail(accepted.text).followUps).toEqual([line])
  const p = publishPlan({ slug: 's', epic: 'E', spec: SPEC, plan: PLAN, porcelain: '', changedByTasks: [], detail: d })
  expect(p.prBody).toContain('## Follow-ups\n')
  expect(p.prBody).toContain('- major: the `<nav>` has no name (`src/nav.tsx:4`) — qa · pre-existing')
  expect(p.prBody).not.toContain('01.png')
  expect(renderReview(d, null)).toContain('## Follow-ups (pre-existing, not blocking)')
})

test('context: a finished task named to be done again is not blocked, and review is not next', () => {
  const f: Record<string, string> = { ...files(), 'specs/user-login/tasks.md': TASKS.replace(/^status: .*$/gm, 'status: review') }
  const r = context.run(fakeCtx(f), ['implement', 'T1'], {}) as any
  expect(r.text).toContain('**Next:** T1')
  expect(r.text).toContain('· review · re-run (named) ·')
  expect(r.text).not.toContain('blocked by')
  expect(r.text).not.toContain('/sdd:review')
  expect((context.run(fakeCtx(f), ['implement'], {}) as any).text).toContain('next is `/sdd:review`')
})

test('publishPlan and porcelainPaths', () => {
  expect(porcelainPaths('R  a -> b\n?? c\n')).toEqual([{ path: 'b', untracked: false }, { path: 'c', untracked: true }])
  const p = publishPlan({ slug: 's', epic: 'E', spec: SPEC, plan: PLAN, porcelain: '', changedByTasks: [], detail: parseReviewDetail(REVIEW) })
  expect(p.prBody).toContain('A POST /login endpoint')
  expect(p.prBody).toContain('- api: 12 passed — pass')
})

test('constitution show picks sections and a project', () => {
  const r = constitutionShow.run(fakeCtx(files()), [], { section: '2', project: 'api' }) as any
  expect(r.data.commands.map((c: any) => c.project)).toEqual(['api'])
  const all = constitutionShow.run(fakeCtx(files()), [], {}) as any
  expect(all.text).toContain('## §5 WHAT NOT TO DO\n### DO NOT store passwords')
  expect(all.text).toContain('Coverage targets')
  expect((constitutionShow.run(fakeCtx({}), [], {}) as any).ok).toBe(false)
})

test('epic ids: initials, one word, unique by the last word', () => {
  expect(suggestEpic('user-login', [])).toBe('UL')
  expect(suggestEpic('billing', [])).toBe('BILL')
  expect(suggestEpic('user-login', ['UL'])).toBe('ULO')
  expect(suggestEpic('user-login', ['UL', 'ULO', 'ULOG', 'ULOGI', 'ULOGIN'])).toBe(null)
  expect(suggestEpic('a', [])).toBe(null)
  expect((epicSuggest.run(fakeCtx(files()), [], {}) as any).data).toEqual({ epic: 'ULOG', slug: 'user-login', existing: true })
  expect((epicSuggest.run(fakeCtx(files()), ['big-data-import'], {}) as any).data.epic).toBe('BDI')
})

// ---------- capabilities candidates and doctor ----------

test('candidates from installed plugins, enabled state and frontmatter', () => {
  expect(installedFromRegistry('{"plugins":{"git-workflow@szum":[{"installPath":"/p/gw"}]}}')).toEqual([{ key: 'git-workflow@szum', name: 'git-workflow', path: '/p/gw' }])
  expect(enabledPlugins('{"enabledPlugins":{"a@m":true,"b@m":false}}', 'nope').get('b@m')).toBe(false)
  expect(frontmatter('---\nname: x\ndescription: "does y"\n---\nbody')).toEqual({ name: 'x', description: 'does y' })
  expect(frontmatter('---\nname: x\ndescription: >\n  one\n  two\ntools: a\n---')).toEqual({ name: 'x', description: 'one two' })
  const fs = {
    '/home/.claude/plugins/installed_plugins.json': '{"plugins":{"gw@m":[{"installPath":"/p/gw"}]}}',
    '/home/.claude/settings.json': '{"enabledPlugins":{"gw@m":false}}',
    '/p/gw/skills/create-commit/SKILL.md': '---\nname: create-commit\ndescription: commits\n---',
    '/p/gw/agents/dev.md': '---\nname: dev\ndescription: writes code\n---',
  }
  const r = candidates.run(fakeCtx(fs), [], {}) as any
  expect(r.data.candidates.map((c: any) => `${c.kind}:${c.name}:${c.enabled}`)).toEqual(['skill:gw:create-commit:false', 'agent:gw:dev:false'])
  expect(r.text).toContain('NOT enabled')
})

test('doctor check runs the rules through the context io', async () => {
  const r = (await doctorCheck.run(fakeCtx(files(), 'feat/user-login', { 'git status --porcelain': { stdout: '' }, 'sh -c printf %s "$HOME"': { stdout: '/home' } }), [], { offline: true })) as any
  expect(r.ok).toBe(true)
  expect(r.data.checks.length).toBe(7)
  expect(r.text).toContain('# 🩺 SDD Readiness Report')
  expect(renderReport(r.data)).toBe(r.text)
})
