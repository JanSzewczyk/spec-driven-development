// Constants shared by the doctor checks and the board: what the SDD artifacts must contain.
// The prose version of the same list is plugins/sdd/references/formats.md.

import schema from './capabilities.schema.ts'

export type Level = 'pass' | 'warn' | 'fail'

// Sections of specs/constitution.md. Matched on the heading text, ignoring numbering and emoji.
export const CONSTITUTION_SECTIONS: [string, RegExp][] = [
  ['Tech stack', /tech\s*stack/i],
  ['Run/build', /run\s*\/\s*build/i],
  ['Conventions', /conventions/i],
  ['WHAT NOT TO DO', /what\s+not\s+to\s+do/i],
]

// Sections of specs/template.md (the base of every spec.md).
export const SPEC_TEMPLATE_SECTIONS = ['Summary', 'User stories', 'Acceptance criteria', 'Edge cases', 'Non-goals', 'Decisions', 'Open questions']
// Each AC of a spec says how it is verified.
export const SPEC_TEMPLATE_VERIFIED = /verified by/i
// Substituted by `/sdd:spec` with sed; a template without them yields a broken spec.
export const SPEC_TEMPLATE_PLACEHOLDERS = ['{{feature_title}}', '{{feature_slug}}', '{{type}}']

// specs/capabilities.yml: the configuration of the SDD flow. specs/capabilities.md is the format-2
// file `/sdd:doctor init` migrates; it is still read until the next major version.
export const CAPABILITIES_PATH = 'specs/capabilities.yml'
export const LEGACY_CAPABILITIES_PATH = 'specs/capabilities.md'
// `## ` sections of the legacy capabilities.md; `Projects` was `Stack profile` before that.
export const LEGACY_SECTIONS = { projects: 'Projects', oldProjects: 'Stack profile', implementation: 'Implementation', actions: 'Actions', review: 'Review', generated: 'Generated / out-of-band paths' }

// The shape of capabilities.yml (keys, allowed values, defaults, patterns) is defined once, in
// capabilities.schema.json (capabilities.schema.ts is its generated copy). Everything below is read from it; edit the schema, not these lines.
const props = schema.properties
const impl = props.implementation.properties
const roles = schema.$defs.roles.properties
const review = props.review.properties
const planning = props.planning.properties
const strings = (xs: (string | null)[]) => xs.filter((x): x is string => x !== null)
const oneOf = (values: string[]) => new RegExp('^(?:' + values.join('|') + ')$')

export const CAPABILITIES_KEYS = Object.keys(props)
export const PROJECT_KEYS = Object.keys(props.projects.items.properties)
export const IMPLEMENTATION_KEYS = Object.keys(props.implementation.properties)
export const ACTION_KEYS = Object.keys(props.actions.properties)

// Allowed values: the regexes below are built from them.
export const DEVELOPER_TESTS_VALUES = strings(impl.developer_tests.enum)
export const TESTS_VALUES = strings(review.tests.enum)
export const PUBLISH_VALUES = strings(review.publish.enum)
export const EVIDENCE_VALUES = strings(review.evidence.enum)
export const CI_VALUES = strings(review.ci.enum)

// The two roles of a task: skill:<name> | agent:<name> | command:<shell>, else in-session (code) or none (tests).
export const ROLE_KEYS = Object.keys(roles)
export const ROLE_VALUES: Record<string, RegExp> = {
  code: new RegExp(schema.$defs.codeFlow.pattern),
  tests: new RegExp(schema.$defs.testsFlow.pattern),
}
export const ROLE_DEFAULTS = { code: roles.code.default as string, tests: roles.tests.default as string }
// `implementation:` keys with one value.
export const IMPLEMENTATION_SETTINGS: Record<string, RegExp> = {
  developer_tests: oneOf(DEVELOPER_TESTS_VALUES),
  parallel: new RegExp(impl.parallel.pattern),
  fix_rounds: new RegExp(impl.fix_rounds.pattern),
}
export const IMPLEMENTATION_SETTING_DEFAULTS: Record<string, string> = {
  developer_tests: impl.developer_tests.default,
  parallel: String(impl.parallel.default),
  fix_rounds: String(impl.fix_rounds.default),
}
// `review:` keys with one value; `projects` and `checks` are checked apart.
export const REVIEW_KEYS: Record<string, RegExp> = {
  tests: oneOf(TESTS_VALUES),
  publish: oneOf(PUBLISH_VALUES),
  default: new RegExp(review.default.pattern),
  evidence: oneOf(EVIDENCE_VALUES),
  ci: oneOf(CI_VALUES), // whether the sdd-check GitHub workflow is wanted
}
export const REVIEW_DEFAULTS: Record<string, string> = { tests: review.tests.default, publish: review.publish.default, default: review.default.default, evidence: review.evidence.default }
// `planning:` keys with one value; `agents` is checked apart.
export const PLANNING_KEYS: Record<string, RegExp> = {
  research: oneOf(strings(planning.research.enum)),
  review: oneOf(strings(planning.review.enum)),
}
export const PLANNING_DEFAULTS: Record<string, string> = { research: planning.research.default, review: planning.review.default }

export const SPEC_STATUSES = ['draft', 'clarified', 'planned', 'in-progress', 'done']
export const PLAN_STATUSES = ['draft', 'tasks-ready', 'in-progress', 'done']
export const TASK_STATUSES = ['draft', 'in-progress', 'review', 'done']

// Columns of the constitution §2 table; `dev / ui-preview` is the name used before the rename.
export const COMMAND_COLUMNS = ['test', 'coverage', 'typecheck', 'lint', 'e2e', 'dev']
export const COMMAND_COLUMN_ALIASES: Record<string, string> = { 'dev / ui-preview': 'dev', 'dev/ui-preview': 'dev', 'ui-preview': 'dev' }
// Names a `Command | Invocation` list uses for a column, besides the column's own.
export const COMMAND_NAME_ALIASES: Record<string, string[]> = { coverage: ['test:coverage'], typecheck: ['type-check', 'check-types', 'tsc'], lint: ['biome:check', 'check'], e2e: ['test:e2e'], dev: ['start'] }

// Version of the artifact format (capabilities keys, tasks.md header). A lower `format:` in
// capabilities.yml (or a legacy capabilities.md) means `/sdd:doctor init` has migrations to apply.
export const SDD_FORMAT: number = props.format.const
// `<!-- sdd-format: N -->` in the legacy capabilities.md.
export const SDD_FORMAT_MARKER = /<!--\s*sdd-format:\s*(\d+)\s*-->/

// Files `/sdd:doctor init` writes: uncommitted ones do not make the tree dirty for check 4.
export const SDD_SETUP_FILES = /^(?:specs\/(?:_?constitution\.md|_?template\.md|capabilities\.(?:yml|md)|[^/]+\/tasks\.md)|\.claude\/(?:capabilities\.md|settings\.json)|\.github\/workflows\/sdd-check\.yml)$/

// Epic id in tasks.md: 2-8 capital letters from the slug (ULOG). Older ids carry a
// dash and 4 hex characters (ULOG-7f3a); ids never change, so those stay valid.
export const EPIC_ID = /^[A-Z]{2,8}(?:-[0-9a-f]{4})?$/
// The sdd-check workflow the doctor installs; its first lines carry `# sdd-workflow: <n>`.
export const WORKFLOW_PATH = '.github/workflows/sdd-check.yml'
export const WORKFLOW_VERSION = 3
export const WORKFLOW_MARKER = /^#\s*sdd-workflow:\s*(\d+)\s*$/m
