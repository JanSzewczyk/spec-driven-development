// Read and change specs/capabilities.yml by dotted key. A change is written only when the doctor's
// capabilities rules find nothing new in the result, so the CLI and `/sdd:doctor check` agree on
// what a valid file is. Pure. No mods API in here.
import { parseCapabilities, planningAgents, reviewChecks } from './capabilities.ts'
import type { Capabilities } from './capabilities.ts'
import { runChecks } from './check.ts'
import type { Finding, Snapshot } from './check.ts'
import { effectiveConfig } from './config.ts'
import { ROLE_KEYS, WORKFLOW_VERSION } from './formats.ts'
import { setYamlList, setYamlScalar, wrapYamlScalar } from './yaml-edit.ts'

export type ConfigValue = { value: string; source: 'set' | 'default' }

const FIXED: Record<string, string[]> = {
  planning: ['research', 'review', 'agents'],
  implementation: ['developer_tests', 'parallel', 'fix_rounds'],
  actions: ['branch', 'commit', 'pr'],
  review: ['tests', 'publish', 'default', 'evidence', 'ci', 'checks'],
}

// Every value /sdd:implement, /sdd:review and the git actions use, by dotted key, set or default.
export function configValues(caps: Capabilities): Record<string, ConfigValue> {
  const out: Record<string, ConfigValue> = {}
  for (const sec of effectiveConfig(caps, null).sections) {
    const name = sec.title.toLowerCase()
    for (const e of sec.entries) {
      const key = e.path ?? (FIXED[name]?.includes(e.key) ? `${name}.${e.key}` : `${name}.projects.${e.key}`)
      out[key] = { value: e.value, source: e.source }
    }
  }
  return out
}

function capabilityFindings(text: string): Finding[] {
  const snapshot: Snapshot = {
    mode: 'ci',
    workflow: `# sdd-workflow: ${WORKFLOW_VERSION}`, // judged elsewhere: a missing workflow is not this edit's problem
    constitution: null,
    template: null,
    capabilities: text,
    legacyCapabilities: null,
    legacy: [],
    features: [],
    settings: null,
    git: { isRepo: true, clean: true, gh: null, ghAuth: null },
    paths: {},
    tools: {},
    flows: {},
  }
  return runChecks(snapshot).checks.find((c) => c.id === 3)?.findings ?? []
}

const DEFAULTS_NOTE = /are all at their defaults/

export type ConfigEdit = { ok: true; text: string; previous: string } | { ok: false; error: string }

// The keys whose value is a list; `config set` edits them with --add / --remove or a whole list.
export const LIST_KEYS = ['review.checks', 'planning.agents']

export function setConfigValue(text: string, key: string, value: string): ConfigEdit {
  const path = key.split('.').filter(Boolean)
  if (path.length === 0) return { ok: false, error: 'give a key, e.g. implementation.default' }
  if (['format', 'projects', 'generated'].includes(path[0])) return { ok: false, error: `${path[0]} is written by /sdd:doctor init; edit it by hand if you must` }
  if (LIST_KEYS.includes(path.join('.'))) return { ok: false, error: `${path.join('.')} is a list: use \`sdd config set ${path.join('.')} --add <value>\`, \`--remove <value>\` or a comma-separated list` }
  // `….code` / `….tests` under a format-3 single value: turn it into a `code:` mapping first.
  const isRole = path[0] === 'implementation' && ROLE_KEYS.includes(path.at(-1)!)
  return validated(text, (t) => setYamlScalar(isRole ? wrapYamlScalar(t, path.slice(0, -1), 'code') : t, path, value), path.join('.'))
}

// A list key: `set` replaces it, `add` / `remove` change one entry and keep the rest in order.
export function setConfigList(text: string, key: string, change: { set?: string[]; add?: string[]; remove?: string[] }): ConfigEdit {
  if (!LIST_KEYS.includes(key)) return { ok: false, error: `${key} is not a list key (${LIST_KEYS.join(', ')})` }
  const before = parseCapabilities(text)
  const current = key === 'review.checks' ? reviewChecks(before) : key === 'planning.agents' ? planningAgents(before) : []
  let items = change.set ?? current
  for (const a of change.add ?? []) if (!items.includes(a)) items = [...items, a]
  items = items.filter((i) => !(change.remove ?? []).includes(i))
  const missing = (change.remove ?? []).filter((r) => !current.includes(r))
  if (missing.length && !change.set) return { ok: false, error: `${key} has no ${missing.join(', ')} (it is [${current.join(', ')}])` }
  const r = validated(text, (t) => setYamlList(t, key.split('.'), items), key)
  return r.ok ? { ...r, previous: `[${current.join(', ')}]` } : r
}

function validated(text: string, edit: (t: string) => { ok: true; text: string } | { ok: false; error: string }, key: string): ConfigEdit {
  const before = parseCapabilities(text)
  if (before.errors.length > 0) return { ok: false, error: `specs/capabilities.yml does not parse (line ${before.errors[0].line}: ${before.errors[0].message}); fix it first` }
  const done = edit(text)
  if (!done.ok) return done
  const after = parseCapabilities(done.text)
  if (after.errors.length > 0) return { ok: false, error: `the change would not parse (line ${after.errors[0].line}: ${after.errors[0].message})` }
  const old = capabilityFindings(text).map((f) => f.text)
  const added = capabilityFindings(done.text).filter((f) => !old.includes(f.text) && !DEFAULTS_NOTE.test(f.text))
  if (added.length > 0) return { ok: false, error: added.map((f) => f.text).join('; ') }
  return { ok: true, text: done.text, previous: configValues(before)[key]?.value ?? '' }
}
