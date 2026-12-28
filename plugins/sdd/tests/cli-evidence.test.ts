import { expect, test } from 'claude-code/testing'
import { fakeCtx } from './fake-ctx.ts'
import { command as collect } from '../cli/commands/review-collect.ts'
import { command as commitDocs } from '../cli/commands/git-commit-docs.ts'
import { command as brief } from '../cli/commands/task-brief.ts'
import { command as reviewRun } from '../cli/commands/review-run.ts'
import { parseCapabilities } from '../core/capabilities.ts'
import { collectEvidence, evidenceIgnore, runAgents } from '../core/evidence.ts'
import { parseReviewDetail } from '../core/parse.ts'
import { checkTaskChanges } from '../core/task-check.ts'

const CAPS = `format: 4
projects:
  - name: root
    path: .
review:
  default: agent:frontend-team:frontend-reviewer
  projects:
    root: skill:react-review
  checks: [agent:qa-team:qa-engineer, skill:lint-docs]
`
const SPEC = '# Feature: Login\n**Branch:** feat/login\n**Status:** in-progress\n## Acceptance criteria\n- [ ] AC1: logs in\n'
const TASKS = '# Tasks\n**Epic:** LOG\n\n### T1: Menu\nproject: root\nstatus: in-progress\ndepends_on: []\nacceptance: AC1\nfiles: src/menu.tsx\n'
const REVIEW = `# Review
**Verdict:** NOT READY

## Audits
- qa-engineer (extra check): FAIL — 0 critical, 1 major, 0 minor
  - Major: the menu closes on Tab (\`src/menu.tsx:3\`) ([evidence](review/run-1/qa-engineer/01.png))

## Blockers
- must fix: the menu closes on Tab (\`src/menu.tsx:3\`) ([evidence](review/run-1/qa-engineer/01.png), [2](review/run-1/qa-engineer/02.png)) — qa-engineer · T1
- acceptable: restyle — spec-verifier · none
`
const base = () => ({ 'specs/capabilities.yml': CAPS, 'specs/login/spec.md': SPEC, 'specs/login/tasks.md': TASKS })
const GIT = { 'git rev-parse --short HEAD': { stdout: 'abc1234\n' }, 'git status --porcelain': { stdout: ' M specs/login/tasks.md\n' } }

test('run: numbers the runs, names a report per agent and gives a check its evidence folder', () => {
  const files: Record<string, string> = base()
  const r = reviewRun.run(fakeCtx(files, 'feat/login', GIT), [], {}) as any
  expect(r.data.dir).toBe('specs/login/review/run-1')
  expect(r.data.previous).toBe(null)
  expect(r.data.agents.map((a: any) => [a.agent, a.role, a.report])).toEqual([
    ['sdd:spec-verifier', 'verifier', 'specs/login/review/run-1/spec-verifier.md'],
    ['frontend-team:frontend-reviewer', 'audit', 'specs/login/review/run-1/frontend-reviewer.md'],
    ['qa-team:qa-engineer', 'check', 'specs/login/review/run-1/qa-engineer/report.md'],
  ])
  expect(r.text).toContain('- Evidence folder: `specs/login/review/run-1/qa-engineer/`')
  expect(/<!-- sdd:spec-verifier · run 1 · \d{4}-\d\d-\d\d · abc1234 -->/.test(r.text)).toBe(true)
  files['specs/login/review/run-1/spec-verifier.md'] = 'x'
  const dirty = reviewRun.run(fakeCtx(files, 'feat/login', { ...GIT, 'git status --porcelain': { stdout: ' M src/a.ts\n' } }), [], {}) as any
  expect([dirty.data.run, dirty.data.previous]).toEqual([2, 'specs/login/review/run-1'])
  expect(dirty.text).toContain('abc1234 + uncommitted changes')
})

test('agents with the same last name keep their plugin in the file name', () => {
  const caps = parseCapabilities('format: 4\nreview:\n  default: agent:web:reviewer\n  checks: [agent:api:reviewer]\n')
  expect(runAgents(caps, 'd').map((a) => a.report)).toEqual(['d/spec-verifier.md', 'd/web-reviewer.md', 'd/api-reviewer/report.md'])
})

test('gitignore: reports only by default, the last run\'s images with `all`', () => {
  expect(evidenceIgnore('reports', 2)).toContain('*\n!*/\n!.gitignore\n!*.md\n')
  expect(evidenceIgnore('reports', 2)).not.toContain('png')
  expect(evidenceIgnore('all', 2)).toContain('!/run-2/**/*.png')
})

const dir = 'specs/login/review/run-1'
test('collect: copies evidence from a temp folder and makes every link relative', () => {
  const files: Record<string, string> = {
    ...base(),
    '/private/tmp/w.1/01.png': 'A',
    '/tmp/w.2/01.png': 'B',
    [`${dir}/qa-engineer/00.png`]: 'own',
    [`${dir}/qa-engineer/report.md`]: `Shots: /private/tmp/w.1/01.png, \`file:///tmp/w.2/01.png\`. ![a](/repo/${dir}/qa-engineer/00.png) ![b](gone.png) /tmp/w.9/x.png\n`,
    [`${dir}/reviewer.md`]: 'See /tmp/w.2/ for more.\n',
  }
  const r = collect.run(fakeCtx(files, 'feat/login'), [], {}) as any
  expect(files[`${dir}/qa-engineer/report.md`]).toBe('Shots: 01.png, `2-01.png`. ![a](00.png) ![b](gone.png) /tmp/w.9/x.png\n')
  expect([files[`${dir}/qa-engineer/01.png`], files[`${dir}/qa-engineer/2-01.png`]]).toEqual(['A', 'B'])
  expect(r.data.reports[0].missing).toEqual(['/tmp/w.9/x.png', 'gone.png'])
  expect(files[`${dir}/reviewer.md`]).toBe('See reviewer/ for more.\n')
  expect(files[`${dir}/reviewer/01.png`]).toBe('B')
  const again = collect.run(fakeCtx(files, 'feat/login'), [], {}) as any
  expect(again.data.reports.flatMap((x: any) => x.copied)).toEqual([])
})

test('collect: takes only evidence files, only from a temp folder', () => {
  const run = (text: string, root = '/repo') => collectEvidence({ root, dir, report: `${dir}/qa/report.md`, text, exists: () => true, files: () => null })
  for (const t of ['/Users/me/.ssh/id.txt', '/tmp/w/../../etc/a.txt', '/tmp/w/key.pem', '/tmp/w/notes.md', 'https://x.dev/tmp/a.png']) expect(run(t)).toEqual({ text: t, copies: [], missing: [] })
  expect(run('/tmp/repo/src/a.json', '/tmp/repo').copies).toEqual([])
})

test('review.md: an evidence link is data of the blocker, not part of its text', () => {
  const d = parseReviewDetail(REVIEW)
  expect(d.blockers[0]).toEqual({ mustFix: true, text: 'the menu closes on Tab (`src/menu.tsx:3`)', check: 'qa-engineer', task: 'T1', evidence: ['review/run-1/qa-engineer/01.png', 'review/run-1/qa-engineer/02.png'] })
  expect(d.blockers[1].evidence).toBe(undefined)
  expect(d.audits[0].findings).toEqual([{ severity: 'major', text: 'the menu closes on Tab', at: 'src/menu.tsx:3' }])
  const text = (brief.run(fakeCtx({ ...base(), 'specs/login/review.md': REVIEW }, 'feat/login'), ['T1'], {}) as any).text
  expect(text).toContain('evidence, open it first: `specs/login/review/run-1/qa-engineer/01.png`, `specs/login/review/run-1/qa-engineer/02.png`')
})

test('the runs\' reports wait for READY: not an implementer\'s edit, not in the docs commit', () => {
  expect(checkTaskChanges({ slug: 'login', files: [`${dir}/spec-verifier.md`], tasks: [], commits: [], generated: [] }).ok).toBe(true)
  const status = (review: string) => {
    const calls: string[] = []
    commitDocs.run(fakeCtx({ ...base(), 'specs/login/review.md': review, [`${dir}/spec-verifier.md`]: 'x' }, 'feat/login', {}, { calls }), [], {})
    return calls[0]
  }
  expect(status(REVIEW)).toBe('git status --porcelain -- specs/login/ :(exclude)specs/login/review.md :(exclude)specs/login/review')
  expect(status('# Review\n**Verdict:** READY\n')).toBe('git status --porcelain -- specs/login/')
})

test('review.md: a file git does not keep is named as a local path and still reaches the brief', () => {
  const review = '# Review\n**Verdict:** NOT READY\n\n## Blockers\n- must fix: the menu closes on Tab ([report](review/run-1/qa-engineer/report.md), local: `review/run-1/qa-engineer/01.png`) — qa-engineer · T1\n- must fix: focus is lost (local: `review/run-1/qa-engineer/02.png`, `review/run-1/qa-engineer/axe.json`) — qa-engineer · T1\n'
  const d = parseReviewDetail(review)
  expect(d.blockers.map((b) => [b.text, b.check, b.task, b.evidence])).toEqual([
    ['the menu closes on Tab', 'qa-engineer', 'T1', ['review/run-1/qa-engineer/report.md', 'review/run-1/qa-engineer/01.png']],
    ['focus is lost', 'qa-engineer', 'T1', ['review/run-1/qa-engineer/02.png', 'review/run-1/qa-engineer/axe.json']],
  ])
  const text = (brief.run(fakeCtx({ ...base(), 'specs/login/review.md': review }, 'feat/login'), ['T1'], {}) as any).text
  expect(text).toContain('`specs/login/review/run-1/qa-engineer/01.png`')
  expect(text).toContain('`specs/login/review/run-1/qa-engineer/axe.json`')
})
