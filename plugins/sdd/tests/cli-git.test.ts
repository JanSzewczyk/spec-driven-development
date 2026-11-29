import { expect, test } from 'claude-code/testing'
import { fakeCtx } from './fake-ctx.ts'
import { reconcilePlan, renderReconcile } from '../core/reconcile.ts'
import { parseTasks } from '../core/parse.ts'
import { command as reconcile } from '../cli/commands/task-reconcile.ts'
import { command as land } from '../cli/commands/task-land.ts'
import { command as trailer } from '../cli/commands/git-trailer.ts'
import { command as commitDocs } from '../cli/commands/git-commit-docs.ts'
import { command as repoPrepare } from '../cli/commands/repo-prepare.ts'

const SPEC = '# Feature: Login\n**Branch:** feat/login\n**Status:** in-progress\n'
const PLAN = '# Plan\n**Status:** in-progress\n'
const TASKS = `# Tasks
**Epic:** LOG

### T1: API
project: api
status: in-progress
pr: 12
branch: feat/login--LOG-T1
depends_on: []

### T2: Web
project: web
status: in-progress
branch: feat/login--LOG-T2
depends_on: []

### T3: Docs
project: web
status: in-progress
pr: 14
depends_on: []

### T4: Later
project: web
status: draft
depends_on: []
`
const CAPS = 'format: 3\nprojects:\n  - name: web\n    path: apps/web\n  - name: mobile\n    path: ../mobile\n    repo: true\n'
const files = (): Record<string, string> => ({ 'specs/capabilities.yml': CAPS, 'specs/login/spec.md': SPEC, 'specs/login/plan.md': PLAN, 'specs/login/tasks.md': TASKS })

const PRS = 'gh pr list --base feat/login --state all --limit 200 --json number,state'
const runs = (over: Record<string, any> = {}) => ({
  [PRS]: { stdout: '[{"number":12,"state":"MERGED"},{"number":14,"state":"OPEN"}]' },
  'git merge-base --is-ancestor feat/login--LOG-T2 feat/login': { exitCode: 0 },
  'git log -1 --format=%B feat/login--LOG-T2': { stdout: 'feat: web\n\nTask: LOG-T2\n' },
  'git pull --ff-only': { stdout: '' },
  'git worktree list --porcelain': { stdout: 'worktree /r\nbranch refs/heads/feat/login\n\nworktree /r-T2\nbranch refs/heads/feat/login--LOG-T2\n' },
  'git worktree remove /r-T2': {},
  'git branch -D feat/login--LOG-T1': {},
  'git branch -d feat/login--LOG-T2': {},
  ...over,
})

test('reconcilePlan sorts isolated tasks by merge state', () => {
  const p = reconcilePlan(parseTasks(TASKS), new Map([[12, 'MERGED'], [14, 'CLOSED']]), { T2: false })
  expect([p.merged.map((x) => x.id), p.closed.map((x) => x.id), p.running.map((x) => x.id)]).toEqual([['T1'], ['T3'], ['T2']])
  expect(renderReconcile(p, null)).toContain('--apply')
})

test('reconcile reports without --apply and writes nothing', () => {
  const f = files()
  const ctx = fakeCtx(f, 'feat/login', runs())
  const r = reconcile.run(ctx, [], {}) as any
  expect([r.data.merged.map((x: any) => x.id), r.data.open.map((x: any) => x.id)]).toEqual([['T1', 'T2'], ['T3']])
  expect(ctx.changed).toEqual([])
})

test('reconcile --apply pulls, sets review, removes worktrees and branches', () => {
  const f = files()
  const calls: string[] = []
  const ctx = fakeCtx(f, 'feat/login', runs(), { calls })
  const r = reconcile.run(ctx, [], { apply: true }) as any
  expect(r.data.moved).toEqual(['T1', 'T2'])
  expect(r.data.errors).toEqual([])
  expect(r.data.pulled).toBe(true)
  expect(parseTasks(f['specs/login/tasks.md']).map((t) => `${t.id}:${t.status}:${t.branch}${t.pr}`)).toEqual(['T1:review:', 'T2:review:', 'T3:in-progress:14', 'T4:draft:'])
  expect(calls).toContain('git worktree remove /r-T2')
  expect(calls).toContain('git branch -D feat/login--LOG-T1')
  expect((reconcile.run(fakeCtx(files(), 'main', runs()), [], { apply: true, feature: 'login' }) as any).error).toContain('SDD branch')
})

test('a branch with no task commit is not merged', () => {
  const r = reconcile.run(fakeCtx(files(), 'feat/login', runs({ 'git log -1 --format=%B feat/login--LOG-T2': { stdout: 'chore: start\n' } })), [], {}) as any
  expect(r.data.running.map((x: any) => x.id)).toEqual(['T2'])
})

test('land rebases in the worktree, fast-forwards and sets review; a conflict aborts', () => {
  const f = files()
  const calls: string[] = []
  const ok = runs({ '[/r-T2] git rebase feat/login': {}, 'git merge --ff-only feat/login--LOG-T2': {} })
  const r = land.run(fakeCtx(f, 'feat/login', ok, { calls }), ['T2'], {}) as any
  expect(r.data).toEqual({ task: 'T2', branch: 'feat/login--LOG-T2', worktree: '/r-T2', status: 'review', errors: [] })
  expect(parseTasks(f['specs/login/tasks.md'])[1].status).toBe('review')
  const bad = runs({ '[/r-T2] git rebase feat/login': { exitCode: 1, stderr: 'CONFLICT' }, '[/r-T2] git rebase --abort': {} })
  const c = land.run(fakeCtx(files(), 'feat/login', bad), ['T2'], {}) as any
  expect(c.error).toContain('failed (CONFLICT); aborted')
})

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
