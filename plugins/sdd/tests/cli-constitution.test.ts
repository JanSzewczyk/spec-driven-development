import { expect, test } from 'claude-code/testing'
import { parseCommandTable } from '../core/constitution.ts'
import { addRule } from '../core/doc-edit.ts'
import { rulesOf } from '../core/markdown.ts'

const section = (body: string) => `# Project Constitution\n\n## 2. Run/build commands\n\n${body}\n\n## 3. Architecture\n`

const LIST = `| Command | Invocation | Purpose |
|---------|------------|---------|
| \`dev\` | \`next dev\` | local development server |
| \`test\` | \`vitest run --passWithNoTests\` | full test suite |
| \`test:e2e\` | \`playwright test\` | end to end |
| \`test:unit\` | \`vitest run --project=unit\` | unit project only |
| \`typecheck\` | \`npm run type-check\` → \`next typegen && tsc --noEmit\` | types |
| \`lint\` | \`npm run biome:check\` → \`biome check .\` | lint + format |`

test('§2: a `Command | Invocation | Purpose` list yields every command, one runnable invocation each', () => {
  expect(parseCommandTable(section(LIST))).toEqual([
    { project: 'root', path: '.', commands: { test: 'vitest run --passWithNoTests', coverage: '', typecheck: 'npm run type-check', lint: 'npm run biome:check', e2e: 'playwright test', dev: 'next dev' } },
  ])
})

test('§2: only the first command table counts, a second table adds no projects', () => {
  const rows = parseCommandTable(section(`| Project | Path | test |
|---|---|---|
| root | \`.\` | \`npm test\` |

Other commands:

| Command | Invocation |
|---|---|
| \`build\` | \`next build\` |
| \`storybook\` | \`storybook dev\` |`))
  expect(rows?.map((r) => r.project)).toEqual(['root'])
  expect(rows?.[0].commands.test).toBe('npm test')
})

const RULES = `# Project Constitution

## 5. WHAT NOT TO DO ⛔

<!-- Every entry needs a "Why". -->

### Example template for new entries

> ### DO NOT use \`npm install\` — only \`pnpm\`
>
> **Why:** the sample entry of the template.

> ### DO NOT use arrow functions for named functions
>
> **Why:** consistency.

> ### DO NOT use \`Type[]\`
>
> **Why:** one form.

---

## 6. Testing philosophy
`

test('§5: rules written as blockquotes count, the template sample under "Example" does not', () => {
  expect(rulesOf(RULES)).toEqual([
    { title: 'DO NOT use arrow functions for named functions', body: '**Why:** consistency.' },
    { title: 'DO NOT use `Type[]`', body: '**Why:** one form.' },
  ])
  const dup = addRule(RULES, { title: 'use Type[]', why: 'x', incident: '' }) as { ok: boolean; error: string }
  expect(dup.error).toContain('already has')
})
