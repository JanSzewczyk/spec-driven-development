import { expect, test } from 'claude-code/testing'
import { fakeCtx } from './fake-ctx.ts'
import { command as initTemplate } from '../cli/commands/init-template.ts'
import { runChecks } from '../core/check.ts'
import type { Snapshot } from '../core/check.ts'
import { migrateLegacy, updateTemplate } from '../core/init.ts'

const OLD = `# Feature: {{feature_title}}

**Branch:** {{type}}/{{feature_slug}}
**Status:** draft
**Type:** {{type}}

## Summary (business)

My own guidance.

## User stories

## Acceptance criteria

<!-- Concrete, measurable. Each AC maps to one test. -->

- [ ] AC1: given input X → produces output Y
- [ ] AC2: ...

## Edge cases

## Non-goals (out of scope)

## Open questions

## Testing guidelines

- Unit:
- Integration:
- E2E:
`

const PLUGIN = `# Feature: {{feature_title}}

**Branch:** {{type}}/{{feature_slug}}
**Status:** draft
**Type:** {{type}}
**Size:**  <!-- S | M | L -->

## Summary (business)

## User stories

## Acceptance criteria

<!-- Each AC says how it is verified: a test, or manual steps. -->

- [ ] AC1: given input X → produces output Y — verified by <test | manual steps>
- [ ] AC2: ...

## Edge cases

## Non-goals (out of scope)

## Decisions

<!-- What was decided. -->

- ...

## Open questions
`

const snapshot = (over: Partial<Snapshot>): Snapshot => ({
  mode: 'session', workflow: null, constitution: null, template: PLUGIN, capabilities: null, legacyCapabilities: null, legacy: [], features: [], settings: null,
  git: { isRepo: true, clean: true, gh: true, ghAuth: true }, paths: {}, tools: {}, flows: {}, ...over,
})
const check = (over: Partial<Snapshot>, id: number) => runChecks(snapshot(over)).checks[id - 1]

test('template: an older one warns with fix init, and `sdd init template` adds only what is missing', () => {
  const before = check({ template: OLD }, 2)
  expect(before.status).toBe('warn')
  expect(before.findings.every((f) => f.fix === 'init')).toBe(true)
  const files: Record<string, string> = { 'specs/template.md': OLD, '/plugin/skills/doctor/templates/specs/template.md': PLUGIN }
  const r = initTemplate.run(fakeCtx(files), [], {}) as any
  expect(r.data).toEqual({ added: ['**Size:**', '## Decisions', 'verified by'], removed: ['## Testing guidelines'] })
  const after = files['specs/template.md']
  expect(after).toContain('My own guidance.')
  expect(after).toContain('— verified by <test | manual steps>')
  expect(after.indexOf('## Decisions') < after.indexOf('## Open questions')).toBe(true)
  expect(check({ template: after }, 2).status).toBe('pass')
  expect(updateTemplate(after, PLUGIN).text).toBe(after)
})

const LEGACY_TASKS = (status: string) => `# Tasks
**Epic:** PEDD

### Story S1: schema

\`\`\`yaml
- id: T1.1
  title: schema
  status: done
- id: T1.2
  title: query
  status: ${status}
\`\`\`
`
const feature = (status: string) => ({ slug: 'old', spec: '**Branch:** feat/old\n**Status:** in-progress\n## Acceptance criteria\n- [ ] AC1: x\n', plan: null, tasks: LEGACY_TASKS(status), review: null })

test('features: a finished yaml-list tasks.md is left alone, an open one asks init to convert it', () => {
  expect(check({ features: [feature('done')] }, 7).status).toBe('pass')
  const open = check({ features: [feature('todo')] }, 7)
  expect(open.findings.map((f) => [f.level, f.fix])).toEqual([['fail', 'init']])
  expect(open.summary).toBe('1 finding(s)')
})

const CAPS = 'format: 4\nimplementation:\n  default:\n    code: agent:team:dev\n'
const enabled = (map: Record<string, boolean>) => JSON.stringify({ enabledPlugins: map })

test('capabilities: an agent of a plugin that is not enabled, or only for this user, is flagged', () => {
  const run = (over: Partial<Snapshot>) => check({ capabilities: CAPS, flows: { 'agent:team:dev': true }, ...over }, 3).findings.map((f) => f.text).filter((t) => t.includes('plugin "team"'))
  expect(run({ userSettings: enabled({ 'team@m': true }) })).toEqual([])
  expect(run({ userSettings: enabled({ 'other@m': true }) })[0]).toContain('not enabled')
  expect(run({ userSettings: enabled({ 'team@m': true }), settings: enabled({ 'team@m': false }) })[0]).toContain('not enabled')
  expect(run({ userSettings: enabled({ 'team@m': true }), settings: enabled({ 'sdd@m': true }) })[0]).toContain('only in your own settings')
  expect(run({ userSettings: enabled({ 'team@m': true }), settings: enabled({ 'team@m': true }) })).toEqual([])
})

test('git: uncommitted setup files alone do not count as a dirty tree', () => {
  const git = (dirty: string[]) => check({ git: { isRepo: true, clean: false, gh: true, ghAuth: true, dirty } }, 4)
  expect(git(['specs/template.md', '.github/workflows/sdd-check.yml']).status).toBe('pass')
  expect(git(['specs/template.md', 'src/a.ts']).status).toBe('warn')
})

test('constitution: a mention of the old capabilities.md is flagged once the YAML file exists', () => {
  const run = (capabilities: string | null) => check({ constitution: '## Run/build\nsee specs/capabilities.md', capabilities }, 1).findings.map((f) => f.text).filter((t) => t.includes('capabilities.md'))
  expect(run('format: 4\n').length).toBe(1)
  expect(run(null)).toEqual([])
})

test('migration: a Stack profile that gave no project is listed as dropped', () => {
  const md = '# Project Capabilities\n\n## Stack profile\n- **language**: TypeScript\n'
  expect(migrateLegacy(md, 'format: 4\nprojects: []\n').dropped).toEqual(['Stack profile'])
})
