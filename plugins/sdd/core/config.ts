// The effective configuration: what `/sdd:implement`, `/sdd:review` and the git actions will use,
// value by value, set or default. Pure; shown by the board's Config pane, read by `sdd config`.
import { generatedPaths, implementationProjects, implementationSettings, overrides, planningAgents, reviewChecks, roleEntry, rolesOf, section, text } from './capabilities.ts'
import type { Capabilities, Project } from './capabilities.ts'
import { parseCommandTable } from './constitution.ts'
import type { CommandRow } from './constitution.ts'
import { ACTION_KEYS, IMPLEMENTATION_SETTING_DEFAULTS, PLANNING_DEFAULTS, REVIEW_DEFAULTS, ROLE_DEFAULTS } from './formats.ts'

export type FlowRef = { kind: 'skill' | 'agent' | 'command'; name: string; where: string }
// `parent` names the entry an option belongs to (a project's `tests` under its `code` line); a view
// nests it under that entry. `path`: the dotted key, where it is not `<section>.<key>`.
export type ConfigEntry = { key: string; value: string; source: 'set' | 'default'; parent?: string; path?: string }
export type ConfigSection = { title: string; entries: ConfigEntry[] }
export type Config = { path: string; legacy: boolean; projects: Project[]; commands: CommandRow[]; sections: ConfigSection[]; generated: number; configured: boolean }

const SESSION_GIT = 'the session (git + gh)'

// Every `skill:` / `agent:` / `command:` value the user set in planning, implementation, actions and review.
export function flowRefs(caps: Capabilities): FlowRef[] {
  const out: FlowRef[] = []
  const add = (value: string, where: string) => {
    const m = value.trim().match(/^(skill|agent|command):(\S.*)$/)
    if (m) out.push({ kind: m[1] as FlowRef['kind'], name: m[2].trim(), where })
  }
  for (const a of planningAgents(caps)) add(a, 'Planning agents')
  const roles = (value: ReturnType<typeof roleEntry>, where: string) => {
    add(value.code ?? '', where)
    add(value.tests ?? '', where + ' tests')
  }
  roles(roleEntry(section(caps, 'implementation').default), 'Implementation default')
  for (const [k, v] of implementationProjects(caps)) roles(roleEntry(v), 'Implementation ' + k)
  for (const [k, v] of Object.entries(section(caps, 'actions'))) add(text(v), 'Actions ' + k)
  add(text(section(caps, 'review').default), 'Review default')
  for (const [k, v] of overrides(caps, 'review')) add(v, 'Review ' + k)
  for (const c of reviewChecks(caps)) add(c, 'Review checks')
  return out
}

// What `/sdd:implement`, `/sdd:review` and the git actions will really use: the user's value, or the default.
export function effectiveConfig(caps: Capabilities, constitution: string | null): Config {
  const entry = (key: string, value: string, fallback: string): ConfigEntry => {
    const set = value !== '' && value !== fallback
    return { key, value: value !== '' ? value : fallback, source: set ? 'set' : 'default' }
  }
  const perProject = (own: Map<string, string>, fallback: string, all: boolean): ConfigEntry[] =>
    caps.projects
      .filter((p) => all || own.has(p.name))
      .map((p) => {
        const v = own.get(p.name)
        return v ? { key: p.name, value: v, source: v === fallback ? 'default' : 'set' } : { key: p.name, value: fallback, source: 'default' }
      })

  const plan = section(caps, 'planning')
  const agents = planningAgents(caps)
  const planning: ConfigEntry[] = [
    entry('research', text(plan.research), PLANNING_DEFAULTS.research),
    entry('review', text(plan.review), PLANNING_DEFAULTS.review),
    { key: 'agents', value: agents.length ? agents.join(', ') : 'none', source: agents.length ? 'set' : 'default' },
  ]

  const impl = section(caps, 'implementation')
  // A role line: the code role under the project's name, its tests role nested under it.
  const lines = (name: string, path: string, own: ReturnType<typeof roleEntry>, effective: { code: string; tests: string }): ConfigEntry[] => [
    { key: name, value: effective.code, source: own.code && own.code !== ROLE_DEFAULTS.code ? 'set' : 'default', path: `${path}.code` },
    { key: 'tests', value: effective.tests, source: own.tests && own.tests !== ROLE_DEFAULTS.tests ? 'set' : 'default', parent: name, path: `${path}.tests` },
  ]
  const base = roleEntry(impl.default)
  const own = new Map(implementationProjects(caps))
  const settings = implementationSettings(caps)
  const setting = (key: string, value: string) => entry(key, text(impl[key]) === '' ? '' : value, IMPLEMENTATION_SETTING_DEFAULTS[key])
  const implementation: ConfigEntry[] = [
    ...lines('default', 'implementation.default', base, { code: base.code || ROLE_DEFAULTS.code, tests: base.tests || ROLE_DEFAULTS.tests }),
    ...caps.projects.flatMap((p) => lines(p.name, `implementation.projects.${p.name}`, roleEntry(own.get(p.name)), rolesOf(caps, p.name))),
    setting('developer_tests', settings.developerTests),
    setting('parallel', String(settings.parallel)),
    setting('fix_rounds', String(settings.fixRounds)),
  ]

  const act = section(caps, 'actions')
  const actions: ConfigEntry[] = ACTION_KEYS.map((k) => (text(act[k]) ? { key: k, value: text(act[k]), source: 'set' } : { key: k, value: SESSION_GIT, source: 'default' }))

  const rev = section(caps, 'review')
  const revDefault = entry('default', text(rev.default), REVIEW_DEFAULTS.default)
  const review: ConfigEntry[] = [entry('tests', text(rev.tests), REVIEW_DEFAULTS.tests), entry('publish', text(rev.publish), REVIEW_DEFAULTS.publish), revDefault]
  review.push(...perProject(new Map(overrides(caps, 'review')), revDefault.value, false))
  review.push(entry('evidence', text(rev.evidence), REVIEW_DEFAULTS.evidence))
  review.push(entry('ci', text(rev.ci), 'unset'))
  const checks = reviewChecks(caps)
  review.push({ key: 'checks', value: checks.length ? checks.join(', ') : 'none', source: checks.length ? 'set' : 'default' })

  const sections: ConfigSection[] = [
    { title: 'Planning', entries: planning },
    { title: 'Implementation', entries: implementation },
    { title: 'Actions', entries: actions },
    { title: 'Review', entries: review },
  ]
  return {
    path: caps.path,
    legacy: caps.legacy,
    projects: caps.projects,
    commands: constitution ? (parseCommandTable(constitution) ?? []) : [],
    sections,
    generated: generatedPaths(caps).length,
    configured: sections.some((sec) => sec.entries.some((e) => e.source === 'set' && e.key !== 'ci')), // ci is about CI, not about who does a step
  }
}

