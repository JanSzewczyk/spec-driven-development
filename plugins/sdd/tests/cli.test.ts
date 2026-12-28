import { expect, test } from 'claude-code/testing'
import { applyTaskStatus, setDocStatus, setTaskField, taskBlock, taskFields, taskIdOf } from '../core/tasks-edit.ts'
import { nextTasks } from '../core/next.ts'
import type { NextInput } from '../core/next.ts'
import { renderScalar, setYamlScalar } from '../core/yaml-edit.ts'
import { configValues, setConfigValue } from '../core/config-edit.ts'
import { parseCapabilities } from '../core/capabilities.ts'
import { parseSpec, parsePlanStatus, parseTasks } from '../core/parse.ts'
import { help, parseArgs, render } from '../cli/args.ts'
import { git } from '../cli/command.ts'
import { fakeCtx } from './fake-ctx.ts'
import { command as configGet } from '../cli/commands/config-get.ts'
import { command as configSet } from '../cli/commands/config-set.ts'
import { command as taskNext } from '../cli/commands/task-next.ts'
import { command as taskShow } from '../cli/commands/task-show.ts'
import { command as taskStatus } from '../cli/commands/task-status.ts'
import { command as context } from '../cli/commands/context-skill.ts'
import { command as featureDiff } from '../cli/commands/feature-diff.ts'
import { command as taskBrief } from '../cli/commands/task-brief.ts'
import { command as taskCheck } from '../cli/commands/task-check.ts'
import { command as taskChanges } from '../cli/commands/task-changes.ts'
import { command as taskNewId } from '../cli/commands/task-new-id.ts'
import { command as specAcNext } from '../cli/commands/spec-ac-next.ts'
import { command as reviewShow } from '../cli/commands/review-show.ts'
import { command as constitutionShow } from '../cli/commands/constitution-show.ts'
import { command as epicSuggest } from '../cli/commands/epic-suggest.ts'
import { command as capabilitiesCandidates } from '../cli/commands/capabilities-candidates.ts'
import { command as doctorCheck } from '../cli/commands/doctor-check.ts'
import { command as researchBrief } from '../cli/commands/research-brief.ts'

import { command as docStatus } from '../cli/commands/doc-status.ts'
import { command as specSize } from '../cli/commands/spec-size.ts'
import { command as taskGraph } from '../cli/commands/task-graph.ts'
import { command as specNew } from '../cli/commands/spec-new.ts'
import { command as specAcTick } from '../cli/commands/spec-ac-tick.ts'
import { command as reviewAccept } from '../cli/commands/review-accept.ts'
import { command as reviewCollect } from '../cli/commands/review-collect.ts'
import { command as reviewRun } from '../cli/commands/review-run.ts'
import { command as constitutionAddRule } from '../cli/commands/constitution-add-rule.ts'
import { command as configMigrate } from '../cli/commands/config-migrate.ts'
import { command as initSettings } from '../cli/commands/init-settings.ts'
import { command as initTemplate } from '../cli/commands/init-template.ts'
import { command as initWorkflow } from '../cli/commands/init-workflow.ts'

const READ = [context, featureDiff, taskBrief, taskCheck, taskChanges, taskNewId, specAcNext, reviewShow, constitutionShow, epicSuggest, capabilitiesCandidates, doctorCheck, researchBrief]
import { command as gitTrailer } from '../cli/commands/git-trailer.ts'
import { command as gitCommitDocs } from '../cli/commands/git-commit-docs.ts'
import { command as repoPrepare } from '../cli/commands/repo-prepare.ts'

const EDIT = [docStatus, specSize, taskGraph, specNew, specAcTick, reviewAccept, reviewRun, reviewCollect, constitutionAddRule, configMigrate, initSettings, initTemplate, initWorkflow, gitTrailer, gitCommitDocs, repoPrepare]

const SPEC = `# Feature: User login
**Branch:** feat/user-login
**Status:** planned  <!-- draft → clarified → planned → in-progress → done -->
`
const PLAN = `# Plan\n**Status:** tasks-ready\n`
const TASKS = `# Tasks
**Epic:** ULOG

### T1: API endpoint
project: api
status: draft
depends_on: []
acceptance: AC1
scope:
- add POST /login
files: apps/api/login.py

### T2: Form
project: web
status: draft
depends_on: [T1]
acceptance: AC2

### T3: Docs
project: web
status: draft
depends_on: []

Order: T1 ∥ T3 → T2
`
const CAPS = `format: 4
projects:
  - name: web
    path: apps/web
  - name: api
    path: apps/api
    repo: true

implementation:
  default:
    code: in-session          # who writes the code
    tests: none
  projects:
    api:
      code: agent:python-developer
  parallel: 2                 # independent tasks at once

review:
  tests: run                  # run | skip
  ci: off
`

const input = (over: Partial<NextInput> = {}): NextInput => ({
  branch: 'feat/user-login',
  features: [{ slug: 'user-login', spec: SPEC, plan: PLAN, tasks: TASKS, review: null }],
  capabilities: CAPS,
  legacyCapabilities: null,
  arg: '',
  ...over,
})

// ---------- task next ----------

test('next lists the open tasks in dependency order with blockers and flows', () => {
  const r = nextTasks(input())
  if ('stop' in r) throw new Error(r.stop)
  expect(r.feature).toEqual({ slug: 'user-login', branch: 'feat/user-login', epic: 'ULOG', dir: 'specs/user-login' })
  expect(r.tasks.map((t) => t.id)).toEqual(['T1', 'T2', 'T3'])
  expect(r.tasks.map((t) => t.ready)).toEqual([true, false, true])
  expect(r.tasks[1].blockedBy).toEqual(['T1'])
  expect([r.tasks[0].code, r.tasks[0].tests]).toEqual(['agent:python-developer', 'none'])
  expect(r.tasks[0].repo).toBe(true)
  expect(r.tasks[2].code).toBe('in-session')
  expect(r.tasks[0].fullId).toBe('ULOG-T1')
  expect(r.settings).toEqual({ developerTests: 'none', parallel: 2, fixRounds: 2 })
  expect(r.wave).toEqual(['T1'])
})

test('next with "all" is the same as no argument', () => {
  expect(nextTasks(input({ arg: 'all' }))).toEqual(nextTasks(input()))
})

test('next skips finished tasks and unblocks their dependants', () => {
  const tasks = TASKS.replace('status: draft', 'status: review')
  const r = nextTasks(input({ features: [{ slug: 'user-login', spec: SPEC, plan: PLAN, tasks, review: null }] }))
  if ('stop' in r) throw new Error(r.stop)
  expect(r.tasks.map((t) => t.id)).toEqual(['T2', 'T3'])
  expect(r.tasks[0].ready).toBe(true)
  expect(r.done).toBe(false)
})

test('next for one blocked task stops and names the blockers', () => {
  const r = nextTasks(input({ arg: 'ULOG-T2' }))
  expect('stop' in r && r.stop).toContain('waits for T1')
})

test('next stops on a missing feature, epic, legacy file and cycle', () => {
  const noFeature = nextTasks(input({ branch: 'main' }))
  expect('stop' in noFeature && noFeature.features).toEqual([{ slug: 'user-login', branch: 'feat/user-login' }])
  const noEpic = nextTasks(input({ features: [{ slug: 'user-login', spec: SPEC, plan: PLAN, tasks: TASKS.replace('**Epic:** ULOG', ''), review: null }] }))
  expect('stop' in noEpic && noEpic.stop).toContain('epic id')
  const legacy = nextTasks(input({ capabilities: null, legacyCapabilities: '# caps' }))
  expect('stop' in legacy && legacy.stop).toContain('/sdd:doctor init')
  const cycle = nextTasks(input({ features: [{ slug: 'user-login', spec: SPEC, plan: PLAN, tasks: TASKS.replace('depends_on: []\nacceptance: AC1', 'depends_on: [T2]\nacceptance: AC1'), review: null }] }))
  expect('stop' in cycle && cycle.stop).toContain('cycle')
})

const AGENTS = 'format: 4\nimplementation:\n  default:\n    code: agent:dev\n    tests: agent:qa\n  parallel: 2\n'
const WAVE = `# Tasks
**Epic:** ULOG

### T1: Types
project: web
status: draft
depends_on: []
files: apps/web/types.ts

### T2: List
project: web
status: draft
depends_on: [T1]
files: apps/web/list/**

### T3: Form
project: web
status: draft
depends_on: [T1]
files: apps/web/form.tsx

### T4: Export
project: web
status: draft
depends_on: [T1]
files: apps/web/export.ts
`
const waveFor = (tasks: string, caps = AGENTS) => {
  const r = nextTasks(input({ capabilities: caps, features: [{ slug: 'user-login', spec: SPEC, plan: PLAN, tasks, review: null }] }))
  if ('stop' in r) throw new Error(r.stop)
  return r.wave
}

test('next: the wave holds ready tasks with their own files, up to parallel', () => {
  const after = WAVE.replace('status: draft', 'status: review')
  expect(waveFor(WAVE)).toEqual(['T1'])
  expect(waveFor(after)).toEqual(['T2', 'T3'])
  expect(waveFor(after, AGENTS.replace('parallel: 2', 'parallel: 3'))).toEqual(['T2', 'T3', 'T4'])
  expect(waveFor(after, AGENTS.replace('parallel: 2', 'parallel: 1'))).toEqual(['T2'])
  expect(waveFor(after.replace('files: apps/web/form.tsx', 'files: apps/web/list/row.tsx'))).toEqual(['T2', 'T4'])
})

test('next: a task that reaches shared files, lists none or has no agent runs alone', () => {
  const after = WAVE.replace('status: draft', 'status: review')
  expect(waveFor(after.replace('files: apps/web/list/**', 'files: apps/web/package.json'))).toEqual(['T2'])
  expect(waveFor(after.replace('files: apps/web/form.tsx\n', ''))).toEqual(['T2', 'T4'])
  expect(waveFor(after, AGENTS.replace('code: agent:dev', 'code: skill:x:run'))).toEqual(['T2'])
  expect(waveFor(after, AGENTS.replace('tests: agent:qa', 'tests: command:make t'))).toEqual(['T2'])
  expect(waveFor(after.replace(/files: apps\/web\/(list\/\*\*|form\.tsx)/g, (m) => m + '\ntests: none'), AGENTS)).toEqual(['T2', 'T3'])
})

test('next: tasks in progress are resumed before new ones join', () => {
  const tasks = WAVE.replace('status: draft', 'status: review').replace('### T3: Form\nproject: web\nstatus: draft', '### T3: Form\nproject: web\nstatus: in-progress')
  expect(waveFor(tasks)).toEqual(['T3'])
})

test('next stops on work left on a task branch by an older version', () => {
  const tasks = TASKS.replace('status: draft\ndepends_on: []\nacceptance: AC1', 'status: in-progress\npr: 12\ndepends_on: []\nacceptance: AC1')
  const features = [{ slug: 'user-login', spec: SPEC, plan: PLAN, tasks, review: null }]
  for (const arg of ['', 'T1']) {
    const r = nextTasks(input({ features, arg }))
    expect('stop' in r && r.stop).toContain('T1 (pr 12)')
  }
})

test('next without capabilities.yml falls back to in-session and no tester', () => {
  const r = nextTasks(input({ capabilities: null }))
  if ('stop' in r) throw new Error(r.stop)
  expect([r.tasks[0].code, r.tasks[0].tests]).toEqual(['in-session', 'none'])
  expect(r.wave).toEqual(['T1'])
})

// ---------- task status ----------

const docs = { tasks: TASKS, spec: SPEC, plan: PLAN }

test('the first in-progress moves the task, spec and plan', () => {
  const r = applyTaskStatus(docs, 'T1', 'in-progress')
  if (!r.ok) throw new Error(r.error)
  expect(parseTasks(r.tasks).find((t) => t.id === 'T1')!.status).toBe('in-progress')
  expect(parseSpec(r.spec!).status).toBe('in-progress')
  expect(r.spec).toContain('<!-- draft')
  expect(parsePlanStatus(r.plan!)).toBe('in-progress')
})

test('status keeps a later spec status and every other line', () => {
  const spec = setDocStatus(SPEC, 'done')
  const r = applyTaskStatus({ ...docs, spec }, 'ULOG-T3', 'in-progress')
  if (!r.ok) throw new Error(r.error)
  expect(parseSpec(r.spec!).status).toBe('done')
  expect(r.tasks.split('\n').length).toBe(TASKS.split('\n').length)
})

test('status refuses to move backwards and rejects unknown values', () => {
  const tasks = setTaskField(TASKS, 'T1', 'status', 'review')
  const back = applyTaskStatus({ ...docs, tasks }, 'T1', 'in-progress')
  expect(back.ok).toBe(false)
  expect(applyTaskStatus(docs, 'T1', 'started').ok).toBe(false)
  expect(applyTaskStatus(docs, 'T9', 'review').ok).toBe(false)
})

test('review removes the branch and pr lines an older version wrote', () => {
  const tasks = TASKS.replace('depends_on: [T1]', 'depends_on: [T1]\nbranch: feat/user-login--ULOG-T2\npr: 14')
  const merged = applyTaskStatus({ ...docs, tasks }, 'T2', 'review')
  if (!merged.ok) throw new Error(merged.error)
  const after = parseTasks(merged.tasks).find((t) => t.id === 'T2')!
  expect([after.status, after.branch, after.pr]).toEqual(['review', '', ''])
})

test('task ids, blocks and fields', () => {
  expect([taskIdOf('t2'), taskIdOf('ULOG-T2'), taskIdOf('x')]).toEqual(['T2', 'T2', ''])
  const block = taskBlock(TASKS, 'T1')!
  expect(block[0]).toBe('### T1: API endpoint')
  expect(taskFields(block).scope).toBe('- add POST /login')
  expect(taskBlock(TASKS, 'T3')!.some((l) => l.startsWith('Order:'))).toBe(false)
})

// ---------- config ----------

test('renderScalar quotes only what needs it', () => {
  expect(renderScalar('skill:nextjs:run-nextjs-task')).toBe('skill:nextjs:run-nextjs-task')
  expect(renderScalar('3')).toBe('3')
  expect(renderScalar('')).toBe('null')
  expect(renderScalar('command:make test # x')).toBe('"command:make test # x"')
})

test('config set changes a scalar and keeps its comment column', () => {
  const r = setConfigValue(CAPS, 'review.tests', 'skip')
  if (!r.ok) throw new Error(r.error)
  expect(r.text).toContain('  tests: skip                 # run | skip')
  expect(r.previous).toBe('run')
})

test('config set writes a role; a format-3 single value becomes its code role first', () => {
  const r = setConfigValue(CAPS, 'implementation.projects.api.tests', 'agent:python-tester')
  if (!r.ok) throw new Error(r.error)
  expect(r.text).toContain('      code: agent:python-developer\n      tests: agent:python-tester')
  expect(configValues(parseCapabilities(r.text))['implementation.projects.api.tests']).toEqual({ value: 'agent:python-tester', source: 'set' })
  const old = 'format: 3\nprojects:\n  - name: api\nimplementation:\n  default: agent:dev # who\n  projects:\n    api: agent:py\n'
  const d = setConfigValue(old, 'implementation.default.tests', 'agent:qa')
  if (!d.ok) throw new Error(d.error)
  expect(parseCapabilities(d.text).doc.implementation).toEqual({ default: { code: 'agent:dev', tests: 'agent:qa' }, projects: { api: 'agent:py' } })
  const p = setConfigValue(old, 'implementation.projects.api.code', 'agent:other')
  if (!p.ok) throw new Error(p.error)
  expect((parseCapabilities(p.text).doc.implementation as any).projects.api).toEqual({ code: 'agent:other' })
})

test('config set adds a missing key or section at the end of its parent', () => {
  const r = setConfigValue(CAPS, 'actions.commit', 'skill:git-workflow:create-commit')
  if (!r.ok) throw new Error(r.error)
  expect(r.text.trimEnd().endsWith('actions:\n  commit: skill:git-workflow:create-commit')).toBe(true)
  const p = setConfigValue(CAPS, 'implementation.projects.web.code', 'skill:nextjs:run-nextjs-task')
  if (!p.ok) throw new Error(p.error)
  expect(p.text).toContain('      code: agent:python-developer\n    web:\n      code: skill:nextjs:run-nextjs-task')
})

test('config set refuses what the doctor would flag, lists and init-owned keys', () => {
  const bad = setConfigValue(CAPS, 'implementation.developer_tests', 'foo')
  expect(!bad.ok && bad.error).toContain('unknown value')
  const project = setConfigValue(CAPS, 'implementation.projects.mobile.code', 'in-session')
  expect(!project.ok && project.error).toContain('not a listed project')
  expect(setConfigValue(CAPS, 'projects', 'x').ok).toBe(false)
  const list = setConfigValue(CAPS, 'review.checks', 'agent:qa')
  expect(!list.ok && list.error).toContain('--add')
  expect(setConfigValue(CAPS, 'review.tests.deep', 'x').ok).toBe(false)
})

test('setYamlScalar refuses a path through a list', () => {
  const r = setYamlScalar(CAPS, ['projects', 'name'], 'x')
  expect(!r.ok && r.error).toContain('list')
})

// ---------- CLI ----------

test('parseArgs reads positional arguments and flags', () => {
  expect(parseArgs(['task', 'status', 'T1', 'in-progress', '--branch', 'b', '--pr=12', '--help'])).toEqual({
    positional: ['task', 'status', 'T1', 'in-progress'],
    flags: { branch: 'b', pr: '12', help: true },
  })
})

test('every command follows the contract and shows in help', () => {
  const commands = [configGet, configSet, taskNext, taskShow, taskStatus, ...READ, ...EDIT]
  expect(commands.map((c) => `${c.group} ${c.action}`)).toEqual([
    'config get', 'config set', 'task next', 'task show', 'task status',
    'context *', 'feature diff', 'task brief', 'task check', 'task changes', 'task new-id',
    'spec ac-next', 'review show', 'constitution show', 'epic suggest', 'capabilities candidates', 'doctor check', 'research brief',
    'doc status', 'spec size', 'task graph', 'spec new', 'spec ac-tick', 'review accept', 'review run', 'review collect', 'constitution add-rule', 'config migrate', 'init settings', 'init template', 'init workflow',
    'git trailer', 'git commit-docs', 'repo prepare',
  ])
  for (const c of READ) expect(c.readOnly).toBe(true)
  for (const c of EDIT) expect(c.readOnly).toBe(false)
  for (const c of commands) {
    expect(typeof c.run).toBe('function')
    expect(c.summary.length > 0).toBe(true)
  }
  const text = help(commands)
  for (const c of commands) expect(text).toContain(c.action === '*' ? `sdd ${c.group} ${c.usage}` : `sdd ${c.group} ${c.action}`)
})

test('render prints Markdown unless --json, and JSON for errors', () => {
  expect(render({ ok: true, data: { a: 1 }, text: '# T\n' }, [], false)).toEqual({ code: 0, out: '# T' })
  expect(render({ ok: true, data: { a: 1 }, text: '# T' }, ['x.md'], true)).toEqual({ code: 0, out: '{"a":1,"changed":["x.md"]}' })
  expect(render({ ok: true, data: { a: 1 }, text: '# T' }, ['x.md'], false).out).toBe('# T\n\nChanged: x.md')
  expect(render({ ok: false, code: 2, error: 'no' }, [], false)).toEqual({ code: 2, out: '{"error":"no"}' })
})

test('git() reports a failed or missing command with its output', () => {
  const ctx = fakeCtx({}, 'main', { 'git status --porcelain': { stdout: ' M a\n' }, 'git rev-parse x': { exitCode: 128, stderr: 'bad ref' } })
  expect(git(ctx, ['git', 'status', '--porcelain'])).toEqual({ ok: true, out: ' M a\n' })
  expect(git(ctx, ['git', 'rev-parse', 'x'])).toEqual({ ok: false, error: 'git rev-parse x: bad ref' })
})

const repo = () => ({ 'specs/capabilities.yml': CAPS, 'specs/user-login/spec.md': SPEC, 'specs/user-login/plan.md': PLAN, 'specs/user-login/tasks.md': TASKS })

test('task status writes tasks, spec and plan and reports them', () => {
  const files = repo()
  const ctx = fakeCtx(files)
  const r = taskStatus.run(ctx, ['T1', 'in-progress'], {})
  expect(r).toEqual({ ok: true, data: { task: 'T1', from: 'draft', to: 'in-progress' } })
  expect(ctx.changed).toEqual(['specs/user-login/tasks.md', 'specs/user-login/spec.md', 'specs/user-login/plan.md'])
  const usage = taskStatus.run(fakeCtx(repo()), ['T1'], {})
  expect(!usage.ok && usage.code).toBe(1)
  const off = taskStatus.run(fakeCtx(repo(), 'main'), ['T1', 'review'], {})
  expect(!off.ok && off.code).toBe(2)
})

test('task show and next read through the context', () => {
  const show = taskShow.run(fakeCtx(repo()), ['ULOG-T1'], {})
  expect(show.ok && show.data.fullId).toBe('ULOG-T1')
  const next = taskNext.run(fakeCtx(repo()), ['T2'], {})
  expect(!next.ok && next.code).toBe(2)
})

test('config get and set go through capabilities.yml', () => {
  const files = repo()
  const set = configSet.run(fakeCtx(files), ['review.publish', 'off'], {})
  expect(set.ok).toBe(true)
  const get = configGet.run(fakeCtx(files), ['review.publish'], {})
  expect(get).toEqual({ ok: true, data: { key: 'review.publish', value: 'off', source: 'set' } })
  const missing = configGet.run(fakeCtx({}), [], {})
  expect(!missing.ok && missing.error).toContain('/sdd:doctor init')
})
