import { expect, test } from 'claude-code/testing'
import { fakeCtx } from './fake-ctx.ts'
import { removeYamlKey, setYamlList, setYamlScalar } from '../core/yaml-edit.ts'
import { setConfigList } from '../core/config-edit.ts'
import { applyDocStatus, applyTaskStatus } from '../core/tasks-edit.ts'
import { acceptBlockers, addRule, newSpec, setSpecSize, slugOfBranch, taskGraph, tickCriteria, titleCase, waves } from '../core/doc-edit.ts'
import { migrateLegacy, repairCapabilities, settingsWithDirs, workflowFrom } from '../core/init.ts'
import { parseCapabilities, reviewChecks } from '../core/capabilities.ts'
import { parsePlanStatus, parseReviewDetail, parseSpec, parseTasks } from '../core/parse.ts'
import { parseYaml } from '../core/yaml.ts'
import { command as configSet } from '../cli/commands/config-set.ts'
import { command as taskStatus } from '../cli/commands/task-status.ts'
import { command as docStatus } from '../cli/commands/doc-status.ts'
import { command as taskGraphCmd } from '../cli/commands/task-graph.ts'
import { command as specNew } from '../cli/commands/spec-new.ts'
import { command as specSize } from '../cli/commands/spec-size.ts'
import { command as acTick } from '../cli/commands/spec-ac-tick.ts'
import { command as reviewAccept } from '../cli/commands/review-accept.ts'
import { command as addRuleCmd } from '../cli/commands/constitution-add-rule.ts'
import { command as configMigrate } from '../cli/commands/config-migrate.ts'
import { command as initSettings } from '../cli/commands/init-settings.ts'
import { command as initWorkflow } from '../cli/commands/init-workflow.ts'

const CAPS = `format: 3
projects:
  - name: web
    path: apps/web

review:
  tests: run                  # run | skip
  checks: []                  # run on every review
  ci: off
`
const SPEC = `# Feature: User login
**Branch:** feat/user-login
**Status:** in-progress  <!-- draft → … -->
**Type:** feat

## Acceptance criteria

- [ ] AC1: valid credentials → session cookie
- [x] AC2: wrong password → 401
`
const PLAN = `# Plan\n**Status:** in-progress\n`
const TASKS = `# Tasks: User login
**Epic:** ULOG

### T1: API endpoint for login
project: web
status: review
depends_on: []
acceptance: AC1

### T2: Login form with validation and errors
project: web
status: review
depends_on: [T1]
acceptance: AC2

### T3: Docs
project: web
status: draft
depends_on: []
acceptance: AC1

Order: old
`
const REVIEW = `# Review
**Verdict:** NOT READY

## Blockers

- acceptable: README changed — out of scope · none
- acceptable: rule 3 bent — constitution · T1

## Accepted

## Notes
x
`
const CONSTITUTION = `# C

## 5. WHAT NOT TO DO ⛔

### Example template for new entries

> ### DO NOT x

### DO NOT use npm

**Why:** pnpm only.

---

## 6. Testing philosophy
`
const files = () => ({
  'specs/capabilities.yml': CAPS,
  'specs/constitution.md': CONSTITUTION,
  'specs/template.md': '# Feature: {{feature_title}}\n\n**Branch:** {{type}}/{{feature_slug}}\n**Status:** draft\n**Type:** {{type}}\n**Owner:** {{author}}\n**Created:** {{date}}\n',
  'specs/user-login/spec.md': SPEC,
  'specs/user-login/plan.md': PLAN,
  'specs/user-login/tasks.md': TASKS,
  'specs/user-login/review.md': REVIEW,
})

// ---------- yaml lists ----------

test('setYamlList writes a flow list on the key line and keeps its comment', () => {
  const r = setYamlList(CAPS, ['review', 'checks'], ['agent:qa', 'skill:a,b'])
  if (!r.ok) throw new Error(r.error)
  expect(r.text).toContain('  checks: [agent:qa, "skill:a,b"] # run on every review')
  const short = setYamlList(CAPS, ['review', 'checks'], ['a'])
  expect(short.ok && short.text).toContain('  checks: [a]                 # run on every review')
  expect(parseYaml(r.text).errors).toEqual([])
  const block = setYamlList('review:\n  checks:\n    - a\n    - b\n  ci: on\n', ['review', 'checks'], ['c'])
  expect(block.ok && block.text).toBe('review:\n  checks: [c]\n  ci: on\n')
  const added = setYamlList('review:\n  tests: run\n', ['review', 'checks'], ['x'])
  expect(added.ok && added.text).toContain('  checks: [x]')
  expect(setYamlList(CAPS, ['review', 'tests'], ['x']).ok).toBe(false)
  expect(removeYamlKey(CAPS, ['review', 'ci'])).not.toContain('ci:')
})

test('config set on review.checks: --add, --remove, a whole list; validated like scalars', () => {
  const add = setConfigList(CAPS, 'review.checks', { add: ['agent:qa'] })
  if (!add.ok) throw new Error(add.error)
  expect(reviewChecks(parseCapabilities(add.text))).toEqual(['agent:qa'])
  const rm = setConfigList(add.text, 'review.checks', { remove: ['agent:qa'] })
  expect(rm.ok && reviewChecks(parseCapabilities(rm.text))).toEqual([])
  expect(setConfigList(CAPS, 'review.checks', { remove: ['x'] }).ok).toBe(false)
  expect(setConfigList(CAPS, 'review.checks', { add: ['bogus'] }).ok).toBe(false)
  const files_ = files()
  const r = configSet.run(fakeCtx(files_), ['review.checks'], { add: 'agent:qa' }) as any
  expect(r.ok && r.data.value).toBe('[agent:qa]')
  const whole = configSet.run(fakeCtx(files_), ['review.checks', '[]'], {}) as any
  expect(whole.ok).toBe(true)
  expect(files_['specs/capabilities.yml']).toContain('checks: []')
})

// ---------- statuses ----------

test('doc status moves forward only; a later status is kept', () => {
  const r = applyDocStatus('**Status:** draft  <!-- x -->', 'spec', 'clarified')
  expect(r.ok && r.text).toBe('**Status:** clarified  <!-- x -->')
  expect(applyDocStatus('**Status:** planned', 'spec', 'clarified').ok).toBe(false)
  expect(applyDocStatus('**Status:** draft', 'plan', 'planned').ok).toBe(false)
  const f = files()
  const keep = docStatus.run(fakeCtx(f), ['spec', 'planned'], {}) as any
  expect(keep.data).toEqual({ doc: 'spec', status: 'in-progress', unchanged: true })
  const up = docStatus.run(fakeCtx(f), ['plan', 'done'], {}) as any
  expect(up.data).toEqual({ doc: 'plan', from: 'in-progress', to: 'done' })
})

test('the last done task closes spec and plan; --reopen moves back only as documented', () => {
  const docs = { tasks: TASKS.replace('status: draft', 'status: done'), spec: SPEC, plan: PLAN }
  const one = applyTaskStatus(docs, 'T1', 'done')
  if (!one.ok) throw new Error(one.error)
  expect(parseSpec(one.spec!).status).toBe('in-progress')
  const two = applyTaskStatus({ ...docs, tasks: one.tasks }, 'T2', 'done')
  if (!two.ok) throw new Error(two.error)
  expect([parseSpec(two.spec!).status, parsePlanStatus(two.plan!)]).toEqual(['done', 'done'])
  expect(applyTaskStatus(docs, 'T1', 'in-progress').ok).toBe(false)
  const back = applyTaskStatus(docs, 'T1', 'in-progress', { reopen: true })
  expect(back.ok && parseSpec(back.spec!).status).toBe('in-progress')
  expect(applyTaskStatus({ ...docs, tasks: TASKS }, 'T3', 'in-progress', { reopen: true }).ok).toBe(false)
  expect(applyTaskStatus(docs, 'T1', 'draft', { reopen: true }).ok).toBe(true)
  expect(applyTaskStatus(docs, 'T1', 'review', { reopen: true }).ok).toBe(false)
})

test('task status takes several ids', () => {
  const f = files()
  const r = taskStatus.run(fakeCtx(f), ['T1,T2', 'done'], {}) as any
  expect(r.data.tasks.map((t: any) => t.to)).toEqual(['done', 'done'])
  expect(parseTasks(f['specs/user-login/tasks.md']).map((t) => t.status)).toEqual(['done', 'done', 'draft'])
  expect(parseSpec(f['specs/user-login/spec.md']).status).toBe('in-progress')
})

// ---------- tasks graph ----------

test('waves and the task graph: Flow block and Order line from depends_on', () => {
  expect(waves(parseTasks(TASKS))).toEqual([['T1', 'T3'], ['T2']])
  const r = taskGraph(TASKS)
  if (!r.ok) throw new Error(r.error)
  expect(r.order).toBe('Order: T1 ∥ T3 → T2')
  expect(r.text).toContain('## Flow\n\n```mermaid\nflowchart LR\n  T1["T1 API endpoint for login"] --> T2["T2 Login form with validation and errors"]\n  T3["T3 Docs"]\n```')
  expect(r.text).toContain('\nOrder: T1 ∥ T3 → T2\n')
  expect(r.text.indexOf('## Flow')).toBeLessThan(r.text.indexOf('### T1'))
  const again = taskGraph(r.text)
  expect(again.ok && again.text).toBe(r.text)
  expect(taskGraph(TASKS.replace('depends_on: []\nacceptance: AC1\n\n### T2', 'depends_on: [T2]\nacceptance: AC1\n\n### T2')).ok).toBe(false)
  const f = files()
  expect((taskGraphCmd.run(fakeCtx(f), [], {}) as any).data.order).toBe('Order: T1 ∥ T3 → T2')
})

// ---------- spec ----------

test('spec size adds or replaces **Size:** and refuses XL', () => {
  const spec = '# Feature: X\n**Branch:** feat/x\n**Status:** draft\n**Type:** feat\n'
  const added = setSpecSize(spec, 'm')
  if (!added.ok) throw new Error(added.error)
  expect(added.text.split('\n')[4]).toStartWith('**Size:** M  <!--')
  expect(parseSpec(added.text).size).toBe('M')
  const again = setSpecSize(added.text, 'L')
  if (!again.ok) throw new Error(again.error)
  expect(again.from).toBe('M')
  expect(again.text).toContain('**Size:** L  <!--')
  expect(setSpecSize(spec, 'XL').ok).toBe(false)
  // the template seeds an empty **Size:**: unset until /sdd:clarify sizes it, then filled in place
  const seeded = '# Feature: X\n**Branch:** feat/x\n**Type:** feat\n**Size:**  <!-- S | M | L: set by /sdd:clarify -->\n'
  expect(parseSpec(seeded).size).toBe('')
  const filled = setSpecSize(seeded, 'S')
  if (!filled.ok) throw new Error(filled.error)
  expect(filled.text.match(/\*\*Size:\*\*/g)?.length).toBe(1)
  expect(filled.text).toContain('**Size:** S  <!-- S | M | L')
  const f: Record<string, string> = { 'specs/x/spec.md': spec }
  const r = specSize.run(fakeCtx(f, 'feat/x'), ['S'], {}) as any
  expect(r.ok && r.data.to).toBe('S')
  expect(parseSpec(f['specs/x/spec.md']).size).toBe('S')
  expect((specSize.run(fakeCtx(f, 'feat/x'), ['XL'], {}) as any).code).toBe(2)
})

test('spec new fills the template from the branch and refuses an existing spec', () => {
  expect(slugOfBranch('feat/User Login')).toBe('user-login')
  expect(titleCase('add user login')).toBe('Add User Login')
  expect(newSpec('{{feature_title}} $& {{type}}\n**Branch:** x', { title: 'A & B', slug: 's', type: 'fix', author: 'me', date: 'd', branch: 'fix/s' })).toBe('A & B $& fix\n**Branch:** fix/s')
  const f: Record<string, string> = files()
  const r = specNew.run(fakeCtx(f, 'feat/csv-export', { 'git config user.name': { stdout: 'Jan\n' } }), ['feat', 'csv', 'export'], {}) as any
  expect(r.data.path).toBe('specs/csv-export/spec.md')
  const spec = parseSpec(f['specs/csv-export/spec.md'])
  expect([spec.title, spec.branch, spec.owner, spec.type]).toEqual(['Csv Export', 'feat/csv-export', 'Jan', 'feat'])
  expect((specNew.run(fakeCtx(f, 'feat/csv-export'), ['x'], {}) as any).ok).toBe(false)
  expect((specNew.run(fakeCtx({}, 'feat/y'), ['y'], {}) as any).error).toContain('template.md')
})

test('ac-tick ticks and unticks, unknown ids refused', () => {
  const r = tickCriteria(SPEC, ['AC1'], ['AC2'])
  expect(r.ok && r.text).toContain('- [x] AC1: valid')
  expect(r.ok && r.text).toContain('- [ ] AC2: wrong')
  expect(tickCriteria(SPEC, ['AC9'], []).ok).toBe(false)
  const f = files()
  expect((acTick.run(fakeCtx(f), ['AC1'], { untick: 'ac2' }) as any).data).toEqual({ ticked: ['AC1'], unticked: ['AC2'] })
})

// ---------- review ----------

test('accept blockers: chosen ones move with the reason, none left → READY, must fix refused', () => {
  const one = acceptBlockers(REVIEW, [1], 'docs only')
  if (!one.ok) throw new Error(one.error)
  expect(one.ready).toBe(false)
  expect(parseReviewDetail(one.text).accepted).toEqual(['README changed — out of scope · none — accepted: docs only'])
  expect(parseReviewDetail(one.text).blockers.length).toBe(1)
  const all = acceptBlockers(REVIEW, 'all', 'ok')
  if (!all.ok) throw new Error(all.error)
  expect(parseReviewDetail(all.text).verdict).toBe('READY')
  expect(all.text).toContain('## Blockers\n\n- none\n\n## Accepted')
  expect(all.text).toContain('## Notes\nx')
  expect(acceptBlockers(REVIEW.replace('acceptable: README', 'must fix: README'), 'all', 'x').ok).toBe(false)
  expect(acceptBlockers(REVIEW, [1], '').ok).toBe(false)
  const f = files()
  expect((reviewAccept.run(fakeCtx(f), [], { all: true, reason: 'fine' }) as any).data.verdict).toBe('READY')
})

// ---------- constitution ----------

test('add-rule appends after the last §5 entry, before the rule line', () => {
  const r = addRule(CONSTITUTION, { title: 'commit .env files', why: 'secrets leak', incident: 'login — 2026-11-29 — .env pushed' })
  if (!r.ok) throw new Error(r.error)
  expect(r.title).toBe('DO NOT commit .env files')
  expect(r.text).toContain('**Why:** pnpm only.\n\n### DO NOT commit .env files\n\n**Why:** secrets leak\n\n**Incident:** login — 2026-11-29 — .env pushed\n\n---\n\n## 6.')
  expect(addRule(r.text, { title: 'DO NOT commit .env files', why: 'x', incident: '' }).ok).toBe(false)
  expect(addRule(CONSTITUTION, { title: 'x', why: '', incident: '' }).ok).toBe(false)
  const f = files()
  expect((addRuleCmd.run(fakeCtx(f), [], { title: 'skip tests', why: 'regressions' }) as any).data.added).toBe('DO NOT skip tests')
})

// ---------- init ----------

const TEMPLATE = `# yaml-language-server: $schema=https://raw.githubusercontent.com/JanSzewczyk/spec-driven-development/v9.9.9/plugins/sdd/schemas/capabilities.schema.json
format: 4

projects: []
# - name: web

implementation:
  default:
    code: in-session          # who
    tests: none
  projects: {}
  parallel: 2

actions:
  branch: null
  commit: null
  pr: null

review:
  tests: run
  publish: ask
  default: auto
  projects: {}
  checks: []
  ci: null

generated:
  - "**/*.lock"
`
const LEGACY = `# Capabilities
<!-- sdd-format: 2 -->

## Projects
- **web** — app · \`apps/web\` · Next.js
- **mobile** — mobile · \`../mobile\` (repo) · Flutter

## Implementation
default: agent:dev
web: skill:nextjs:run-nextjs-task
isolation: worktree
merge: auto
commit: off

## Actions
commit: skill:create-commit

## Review
tests: skip
checks: agent:qa, agent:a11y

## Generated / out-of-band paths
- \`**/gen/**\`

## Specialist agents
- x
`

test('migrate format 2: every value moves into the template, dropped sections named', () => {
  const r = migrateLegacy(LEGACY, TEMPLATE)
  expect(r.errors).toEqual([])
  const caps = parseCapabilities(r.text)
  expect(caps.errors).toEqual([])
  expect(caps.projects.map((p) => `${p.name}:${p.path}:${p.repo}`)).toEqual(['web:apps/web:false', 'mobile:../mobile:true'])
  expect(caps.doc.implementation).toEqual({ default: { code: 'agent:dev', tests: 'none' }, projects: { web: { code: 'skill:nextjs:run-nextjs-task' } }, parallel: 2 })
  expect((caps.doc.actions as any).commit).toBe('skill:create-commit')
  expect(reviewChecks(caps)).toEqual(['agent:qa', 'agent:a11y'])
  expect((caps.doc.review as any).tests).toBe('skip')
  expect(caps.doc.generated).toEqual(['**/gen/**'])
  expect(r.dropped).toEqual(['Specialist agents'])
  expect(r.notes.join(' ')).toContain('isolation')
  expect(r.notes.join(' ')).toContain('commit: off')
  expect(r.text).toContain('    code: agent:dev           # who')
})

test('repair format 3: values move under code, isolation is removed, $schema pin moved', () => {
  const yml = `# yaml-language-server: $schema=https://raw.githubusercontent.com/JanSzewczyk/spec-driven-development/v2.0.0/plugins/sdd/schemas/capabilities.schema.json
format: 3
projects: []
implementation:
  default: in-session         # who implements
  projects:
    web: agent:fe   # the web one
  isolation: none             # old
  # isolation:                # or: each task on its own
  #   worktree:
  #     merge: pr
  commit: task
`
  const r = repairCapabilities(yml, TEMPLATE, '3.0.0')
  const caps = parseCapabilities(r.text)
  expect(r.errors).toEqual([])
  expect(caps.errors).toEqual([])
  expect(caps.doc.format).toBe(4)
  expect(caps.doc.implementation).toEqual({ default: { code: 'in-session' }, projects: { web: { code: 'agent:fe' } } })
  expect(r.text).toContain('# who implements')
  expect(r.text).toContain('# the web one')
  expect(r.text).not.toContain('isolation')
  expect(r.dropped).toEqual(['implementation.isolation', 'implementation.commit'])
  expect(r.moved).toContain('added review')
  expect(r.text).toContain('/v3.0.0/plugins/sdd/schemas')
  expect(repairCapabilities(r.text, TEMPLATE, '3.0.0').text).toBe(r.text)
})

test('repair format 3: a worktree block goes away with a note; a misplaced parallel stays', () => {
  const r = repairCapabilities('format: 3\nprojects: []\nimplementation:\n  isolation:\n    worktree:\n      merge: pr\n  parallel: 3\n', TEMPLATE, '3.0.0')
  expect(parseCapabilities(r.text).doc.implementation).toEqual({ parallel: 3 })
  expect(r.notes.join()).toContain('isolation')
})

test('settings: sibling paths appended once, malformed JSON refused', () => {
  const r = settingsWithDirs(null, ['../mobile'])
  expect(r.ok && JSON.parse(r.text).permissions.additionalDirectories).toEqual(['../mobile'])
  const again = settingsWithDirs('{"permissions":{"additionalDirectories":["../mobile"],"allow":["x"]},"model":"m"}', ['../mobile', '../api'])
  expect(again.ok && again.added).toEqual(['../api'])
  expect(again.ok && JSON.parse(again.text).permissions.allow).toEqual(['x'])
  expect(settingsWithDirs('{nope', ['a']).ok).toBe(false)
  const f: Record<string, string> = { 'specs/capabilities.yml': 'format: 3\nprojects:\n  - name: m\n    path: ../m\n    repo: true\n' }
  expect((initSettings.run(fakeCtx(f), [], {}) as any).data.added).toEqual(['../m'])
  expect(JSON.parse(f['.claude/settings.json']).permissions.additionalDirectories).toEqual(['../m'])
})

const WORKFLOW = `# sdd-workflow: 2
name: SDD Check

on:
  pull_request:
  push:
    branches: [main]
  schedule:
    - cron: "0 7 * * 1"
  workflow_dispatch:

jobs:
  check:
    steps:
      - uses: JanSzewczyk/spec-driven-development/actions/sdd-check@v{{sdd_version}}
`

test('workflow: version pinned, pull-request-only drops push and schedule, existing triggers kept', () => {
  const all = workflowFrom(WORKFLOW, '3.0.0')
  expect(all.text).toContain('sdd-check@v3.0.0')
  expect(all.text).toContain('  push:')
  const pr = workflowFrom(WORKFLOW, '3.0.0', { prOnly: true })
  expect(pr.text).not.toContain('push:')
  expect(pr.text).not.toContain('schedule:')
  expect(pr.text).toContain('  pull_request:\n  workflow_dispatch:')
  const kept = workflowFrom(WORKFLOW, '3.1.0', { existing: pr.text })
  expect([kept.prOnly, kept.previous]).toEqual([true, 2])
})

test('config migrate, init workflow commands read the plugin templates', () => {
  const plugin = {
    '/plugin/.claude-plugin/plugin.json': '{"version":"3.0.0"}',
    '/plugin/skills/doctor/templates/capabilities.yml.template': TEMPLATE.replace('v9.9.9', 'v{{sdd_version}}'),
    '/plugin/skills/doctor/templates/sdd-check.yml.template': WORKFLOW,
  }
  const f: Record<string, string> = { ...plugin, 'specs/capabilities.md': LEGACY }
  const m = configMigrate.run(fakeCtx(f), [], {}) as any
  expect(m.ok).toBe(true)
  expect(m.data.delete).toEqual(['specs/capabilities.md'])
  expect(f['specs/capabilities.yml']).toContain('/v3.0.0/')
  const w = initWorkflow.run(fakeCtx(f), [], { 'pr-only': true }) as any
  expect(w.data).toEqual({ path: '.github/workflows/sdd-check.yml', version: '3.0.0', prOnly: true, replaced: false, previousVersion: null })
  expect(f['.github/workflows/sdd-check.yml']).toContain('sdd-check@v3.0.0')
})

test('yaml: a single space before a comment stays single, an aligned column is kept', () => {
  const single = setYamlScalar('review:\n  publish: ask # confirm\n', ['review', 'publish'], 'off') as { ok: boolean; text: string }
  expect(single.text).toBe('review:\n  publish: off # confirm\n')
  const aligned = setYamlScalar('review:\n  publish: ask    # confirm\n', ['review', 'publish'], 'off') as { ok: boolean; text: string }
  expect(aligned.text).toBe('review:\n  publish: off    # confirm\n')
})
