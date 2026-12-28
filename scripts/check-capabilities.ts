// Keeps the capabilities.yml contract in one voice. The JSON Schema (plugins/sdd/schemas/capabilities.schema.json)
// is the source of keys, values and defaults; formats.ts reads it. The seeded template and the key table
// in references/capabilities.md are prose and must agree with it.
// Usage: node scripts/check-capabilities.ts   (exit 1 and one line per mismatch)
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseCapabilities } from '../plugins/sdd/core/capabilities.ts'
import {
  ACTION_KEYS,
  CI_VALUES,
  DEVELOPER_TESTS_VALUES,
  EVIDENCE_VALUES,
  IMPLEMENTATION_SETTING_DEFAULTS,
  PLANNING_DEFAULTS,
  PLANNING_KEYS,
  PUBLISH_VALUES,
  REVIEW_DEFAULTS,
  ROLE_DEFAULTS,
  SDD_FORMAT,
  TESTS_VALUES,
} from '../plugins/sdd/core/formats.ts'

const root = join(import.meta.dirname, '..')
const sdd = join(root, 'plugins/sdd')
const read = (p: string) => readFileSync(join(sdd, p), 'utf8')
const problems: string[] = []
const same = (what: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) problems.push(`${what}: ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`)
}
const sorted = (xs: string[]) => [...xs].sort()

// `^(?:a|b)$` → ['a', 'b'].
const enumOf = (re: RegExp) => re.source.replace(/^\^\(\?:|\)\$$/g, '').split('|')

// Every key the reference documents, with its enum values (null: free-form) and default.
const KEYS: Record<string, { values: string[] | null; default: string | null }> = {
  format: { values: null, default: null },
  projects: { values: null, default: null },
  'planning.research': { values: enumOf(PLANNING_KEYS.research), default: PLANNING_DEFAULTS.research },
  'planning.review': { values: enumOf(PLANNING_KEYS.review), default: PLANNING_DEFAULTS.review },
  'planning.agents': { values: null, default: null },
  'implementation.default.code': { values: null, default: ROLE_DEFAULTS.code },
  'implementation.default.tests': { values: null, default: ROLE_DEFAULTS.tests },
  'implementation.projects.<project>.code': { values: null, default: null },
  'implementation.projects.<project>.tests': { values: null, default: null },
  'implementation.developer_tests': { values: DEVELOPER_TESTS_VALUES, default: IMPLEMENTATION_SETTING_DEFAULTS.developer_tests },
  'implementation.parallel': { values: null, default: IMPLEMENTATION_SETTING_DEFAULTS.parallel },
  'implementation.fix_rounds': { values: null, default: IMPLEMENTATION_SETTING_DEFAULTS.fix_rounds },
  ...Object.fromEntries(ACTION_KEYS.map((k) => ['actions.' + k, { values: null, default: null }])),
  'review.tests': { values: TESTS_VALUES, default: REVIEW_DEFAULTS.tests },
  'review.publish': { values: PUBLISH_VALUES, default: REVIEW_DEFAULTS.publish },
  'review.default': { values: null, default: REVIEW_DEFAULTS.default },
  'review.projects.<project>': { values: null, default: null },
  'review.checks': { values: null, default: null },
  'review.evidence': { values: EVIDENCE_VALUES, default: REVIEW_DEFAULTS.evidence },
  'review.ci': { values: CI_VALUES, default: null },
  generated: { values: null, default: null },
}

// 1. The schema is the source of the values; scripts/gen-schema.sh --check keeps the TS module equal.
const schema = JSON.parse(readFileSync(join(root, 'plugins/sdd/schemas/capabilities.schema.json'), 'utf8'))
const p = schema.properties

// 2. The seeded template.
const tpl = parseCapabilities(read('skills/doctor/templates/capabilities.yml.template'))
same('template YAML errors', tpl.errors, [])
same('template format', tpl.format, SDD_FORMAT)
same('template top-level keys', Object.keys(tpl.doc), Object.keys(p))

// 3. The key table in references/capabilities.md: `| `key` | values | default | effect |`.
const rows = new Map<string, string[]>()
const reference = read('references/capabilities.md')
const keysTable = reference.slice(reference.indexOf('\n## Keys'))
for (const line of keysTable.split('\n')) {
  const m = line.match(/^\|\s*`([^`]+)`\s*\|(.*)\|\s*$/)
  if (m) rows.set(m[1], m[2].split('|').map((c) => c.trim()))
}
same('reference keys', sorted([...rows.keys()]), sorted(Object.keys(KEYS)))
const ticks = (cell: string) => [...cell.matchAll(/`([^`]+)`/g)].map((x) => x[1])
for (const [key, want] of Object.entries(KEYS)) {
  const row = rows.get(key)
  if (!row) continue
  if (want.values) same(`reference ${key} values`, sorted(ticks(row[0])), sorted(want.values))
  if (want.default !== null && !ticks(row[1]).includes(want.default)) problems.push(`reference ${key} default: "${row[1]}", expected \`${want.default}\``)
}

if (problems.length > 0) {
  for (const x of problems) console.log('::error::capabilities contract: ' + x)
  process.exit(1)
}
console.log('capabilities contract: schema, template and reference agree')
