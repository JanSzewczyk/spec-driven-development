import { expect, test } from 'claude-code/testing'
import { fakeCtx } from './fake-ctx.ts'
import { command as commitDocs } from '../cli/commands/git-commit-docs.ts'
import { command as brief } from '../cli/commands/task-brief.ts'
import { taskGraph } from '../core/doc-edit.ts'
import { checkTaskChanges } from '../core/task-check.ts'

const SPEC = '# Feature: Login\n**Branch:** feat/login\n**Status:** in-progress\n## Acceptance criteria\n- [ ] AC1: logs in\n'
const TASKS = `# Tasks
**Epic:** LOG

### T1: Skip link
project: root
status: in-progress
depends_on: []
acceptance: AC1
files: src/link.tsx, tests/e2e/a11y.e2e.ts, src/link.test.tsx
notes:
- focus must stay visible
`
const REVIEW = `# Review
**Verdict:** NOT READY

## Blockers
- must fix: a click does nothing (\`src/link.tsx:3\`) — qa · T1
- acceptable: restyle out of scope — spec-verifier · T2

## Verdict
NOT READY ❌
- \`/sdd:implement T1\`: keep the link expanded while pressed.
- \`/sdd:implement T2\`: revert the restyle.
`
const CAPS = 'format: 4\nprojects:\n  - name: root\n    path: .\nimplementation:\n  default:\n    code: agent:dev\n    tests: agent:tester\n'
const CONSTITUTION = '## 2. Run/build commands\n| Project | Path | test | e2e |\n|---|---|---|---|\n| root | `.` | `npm test` | `npm run e2e` |\n'
const files = () => ({ 'specs/capabilities.yml': CAPS, 'specs/constitution.md': CONSTITUTION, 'specs/login/spec.md': SPEC, 'specs/login/tasks.md': TASKS, 'specs/login/review.md': REVIEW })

test('brief: carries the task\'s review blockers, sets the tester\'s files apart and keeps e2e out of a wave', () => {
  const alone = (brief.run(fakeCtx(files(), 'feat/login'), ['T1'], {}) as any).text as string
  expect(alone).toContain('## Review blockers to fix')
  expect(alone).toContain('a click does nothing')
  expect(alone).toContain('keep the link expanded')
  expect(alone).not.toContain('restyle')
  expect(alone).toContain('**Files:** src/link.tsx\n')
  expect(alone).toContain("**The tester's files** (only update an existing one your change breaks): tests/e2e/a11y.e2e.ts, src/link.test.tsx")
  expect(alone).toContain('**Notes:**\n- focus must stay visible')
  expect(alone).toContain('- e2e: `npm run e2e`')
  expect(alone).toContain('Deviations:')
  const wave = (brief.run(fakeCtx(files(), 'feat/login'), ['T1'], { wave: true }) as any).text as string
  expect(wave).not.toContain('npm run e2e')
})

test('changes: the review.md of an earlier run is not an implementer\'s edit under specs/', () => {
  const r = checkTaskChanges({ slug: 'login', files: ['specs/login/review.md'], tasks: [{ id: 'T1', files: ['src/**'] }], commits: [], generated: [] })
  expect(r.ok).toBe(true)
})

test('commit-docs leaves out a review.md that is not READY', () => {
  const paths = 'specs/login/ :(exclude)specs/login/review.md'
  const calls: string[] = []
  const r = commitDocs.run(fakeCtx(files(), 'feat/login', { [`git status --porcelain -- ${paths}`]: { stdout: '?? specs/login/spec.md\n' }, [`git add -- ${paths}`]: {}, [`git commit -m docs(login): add spec, plan and tasks --trailer Epic: LOG -- ${paths}`]: {}, 'git rev-parse --short HEAD': { stdout: 'a\n' } }, { calls }), [], {}) as any
  expect(r.data.committed).toBe(true)
})

test('task graph: a node keeps a whole title, a long one is cut at a word', () => {
  const g = taskGraph('### T1: Back to top button in the footer\ndepends_on: []\n### T2: ' + 'word '.repeat(20) + '\ndepends_on: [T1]\n') as { text: string }
  expect(g.text).toContain('T1["T1 Back to top button in the footer"]')
  expect(g.text).toContain('word…"]')
})
