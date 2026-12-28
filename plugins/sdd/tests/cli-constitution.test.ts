import { expect, test } from 'claude-code/testing'
import { parseCommandTable } from '../core/constitution.ts'

const section = (body: string) => `# Project Constitution\n\n## 2. Run/build commands\n\n${body}\n\n## 3. Architecture\n`

const LIST = `| Command | Invocation | Purpose |
|---------|------------|---------|
| \`dev\` | \`next dev\` | local development server |
| \`test\` | \`vitest run --passWithNoTests\` | full test suite |
| \`test:unit\` | \`vitest run --project=unit\` | unit project only |
| \`typecheck\` | \`npm run type-check\` → \`next typegen && tsc --noEmit\` | types |
| \`lint\` | \`npm run biome:check\` → \`biome check .\` | lint + format |`

test('§2: a `Command | Invocation | Purpose` list yields every command, one runnable invocation each', () => {
  expect(parseCommandTable(section(LIST))).toEqual([
    { project: 'root', path: '.', commands: { test: 'vitest run --passWithNoTests', coverage: '', typecheck: 'npm run type-check', lint: 'npm run biome:check', dev: 'next dev' } },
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
