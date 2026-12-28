import { expect, test } from 'claude-code/testing'
import { fakeCtx } from './fake-ctx.ts'
import { command as trailer } from '../cli/commands/git-trailer.ts'
import { command as commitDocs } from '../cli/commands/git-commit-docs.ts'
import { command as repoPrepare } from '../cli/commands/repo-prepare.ts'
import { command as featureDiff } from '../cli/commands/feature-diff.ts'

const SPEC = '# Feature: Login\n**Branch:** feat/login\n**Status:** in-progress\n'
const PLAN = '# Plan\n**Status:** in-progress\n'
const TASKS = `# Tasks
**Epic:** LOG

### T1: API
project: api
status: in-progress
depends_on: []
`
const CAPS = 'format: 4\nprojects:\n  - name: web\n    path: apps/web\n  - name: mobile\n    path: ../mobile\n    repo: true\n'
const files = (): Record<string, string> => ({ 'specs/capabilities.yml': CAPS, 'specs/login/spec.md': SPEC, 'specs/login/plan.md': PLAN, 'specs/login/tasks.md': TASKS })

test('trailer: present → nothing, missing → amend, pushed or different → refused', () => {
  const f = files()
  const key = 'git log -1 --format=%(trailers:key=Task,valueonly)'
  const has = trailer.run(fakeCtx(f, 'feat/login', { [key]: { stdout: 'LOG-T1\n' } }), ['Task', 'T1'], {}) as any
  expect(has.data).toEqual({ trailer: 'Task: LOG-T1', amended: false })
  const calls: string[] = []
  const add = trailer.run(fakeCtx(f, 'feat/login', { [key]: { stdout: '\n' }, 'git branch -r --contains HEAD': { stdout: '' }, "git commit --amend --no-edit --trailer Task: LOG-T1": {} }, { calls }), ['task', 'LOG-T1'], {}) as any
  expect(add.data.amended).toBe(true)
  const pushed = trailer.run(fakeCtx(f, 'feat/login', { [key]: { stdout: '' }, 'git branch -r --contains HEAD': { stdout: '  origin/feat/login\n' } }), ['Task', 'T1'], {}) as any
  expect(pushed.error).toContain('already pushed')
  const other = trailer.run(fakeCtx(f, 'feat/login', { [key]: { stdout: 'LOG-T2\n' } }), ['Task', 'T1'], {}) as any
  expect(other.error).toContain('not LOG-T1')
  const epic = trailer.run(fakeCtx(f, 'feat/login', { 'git log -1 --format=%(trailers:key=Epic,valueonly)': { stdout: 'LOG\n' } }), ['Epic'], {}) as any
  expect(epic.data.trailer).toBe('Epic: LOG')
})

test('commit-docs commits only the feature folder with the Epic trailer, off-branch refused', () => {
  const calls: string[] = []
  const r = commitDocs.run(fakeCtx(files(), 'feat/login', { 'git status --porcelain -- specs/login/': { stdout: '?? specs/login/\n' }, 'git add -- specs/login/': {}, 'git commit -m docs(login): add spec, plan and tasks --trailer Epic: LOG -- specs/login/': {}, 'git rev-parse --short HEAD': { stdout: 'abc\n' } }, { calls }), [], {}) as any
  expect(r.data).toEqual({ committed: true, sha: 'abc', message: 'docs(login): add spec, plan and tasks', trailer: 'Epic: LOG' })
  const none = commitDocs.run(fakeCtx(files(), 'feat/login', { 'git status --porcelain -- specs/login/': { stdout: '' } }), [], {}) as any
  expect(none.data.committed).toBe(false)
  expect((commitDocs.run(fakeCtx(files(), 'main'), [], { feature: 'login' }) as any).error).toContain('not on the feature branch')
})

test('commit-docs: a re-run that only changes committed documents updates them', () => {
  const message = (status: string) => {
    const calls: string[] = []
    commitDocs.run(fakeCtx(files(), 'feat/login', { 'git status --porcelain -- specs/login/': { stdout: status }, 'git add -- specs/login/': {} }, { calls }), [], {})
    return calls.find((c) => c.startsWith('git commit')) ?? ''
  }
  for (const s of [' M specs/login/tasks.md\n', 'M  specs/login/plan.md\n?? specs/login/research/risks.md\n']) expect(message(s)).toContain('docs(login): update spec, plan and tasks')
  for (const s of ['?? specs/login/\n', ' M specs/login/spec.md\n?? specs/login/tasks.md\n', 'A  specs/login/spec.md\n']) expect(message(s)).toContain('docs(login): add spec, plan and tasks')
})

test('repo prepare: already there, dirty tree stops, else the branch is created from the default branch', () => {
  const at = (cmd: string) => `[../mobile] ${cmd}`
  const there = repoPrepare.run(fakeCtx(files(), 'feat/login', { [at('git branch --show-current')]: { stdout: 'feat/login\n' } }), ['mobile'], {}) as any
  expect(there.data.action).toBe('already on it')
  const dirty = repoPrepare.run(fakeCtx(files(), 'feat/login', { [at('git branch --show-current')]: { stdout: 'main\n' }, [at('git status --porcelain')]: { stdout: ' M a\n' } }), ['mobile'], {}) as any
  expect(dirty.error).toContain('uncommitted')
  const created = repoPrepare.run(
    fakeCtx(files(), 'feat/login', {
      [at('git branch --show-current')]: { stdout: 'main\n' },
      [at('git status --porcelain')]: { stdout: '' },
      [at('git rev-parse --verify --quiet refs/heads/feat/login')]: { exitCode: 1 },
      [at('git symbolic-ref --short --quiet refs/remotes/origin/HEAD')]: { stdout: 'origin/main\n' },
      [at('git checkout -b feat/login main')]: {},
    }),
    ['mobile'],
    {},
  ) as any
  expect(created.data.action).toBe('created from main')
  expect((repoPrepare.run(fakeCtx(files()), ['web'], {}) as any).data.note).toContain('not a sibling')
})

test('feature diff: a stacked branch is measured against its stack-parent, not the default branch', () => {
  const runs = (merged: number) => ({
    'git symbolic-ref --short --quiet refs/remotes/origin/HEAD': { stdout: 'origin/main\n' },
    'git config --get branch.feat/login.stack-parent': { stdout: 'feat/setup\n' },
    'git rev-parse --verify --quiet refs/heads/feat/setup': {},
    'git rev-parse --verify --quiet refs/remotes/origin/main': {},
    'git rev-parse --verify --quiet origin/main': {},
    'git merge-base --is-ancestor feat/setup origin/main': { exitCode: merged },
    'git merge-base HEAD feat/setup': { stdout: 'parent123\n' },
    'git merge-base HEAD origin/main': { stdout: 'main456\n' },
    'git diff --name-status -M parent123': { stdout: 'M\tapps/web/a.ts\n' },
    'git diff --name-status -M main456': { stdout: 'M\tsetup.ts\nM\tapps/web/a.ts\n' },
    'git ls-files --others --exclude-standard': { stdout: '' },
  })
  const only = () => ({ ...files(), 'specs/capabilities.yml': 'format: 4\nprojects:\n  - name: web\n    path: apps/web\n' })
  const stacked = featureDiff.run(fakeCtx(only(), 'feat/login', runs(1)), [], {}) as any
  expect(stacked.data.repos[0].files.map((f: any) => f.path)).toEqual(['apps/web/a.ts'])
  expect(stacked.text).toContain('merge base with feat/setup, the stack parent')
  // The parent already landed in the default branch: the default branch is the base again.
  const landed = featureDiff.run(fakeCtx(only(), 'feat/login', runs(0)), [], {}) as any
  expect(landed.data.repos[0].base).toBe('main456')
})
