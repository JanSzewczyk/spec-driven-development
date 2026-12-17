// `sdd context <skill>`: everything a skill reads before its first step, in one call. Which feature
// this branch works on and its documents, the configuration the skill uses, constitution §2, the
// reference files to load for this configuration, and a stop when the skill cannot run. Pure.
import { generatedPaths, loadCapabilities } from './capabilities.ts'
import type { Capabilities, Project } from './capabilities.ts'
import { configValues } from './config-edit.ts'
import type { ConfigValue } from './config-edit.ts'
import { parseCommandTable } from './constitution.ts'
import type { CommandRow } from './constitution.ts'
import { featureOfBranch } from './features.ts'
import type { FeatureFiles } from './features.ts'
import { findSection, tidy } from './markdown.ts'
import { nextTasks } from './next.ts'
import type { NextResult } from './next.ts'
import { parseEpicId, parsePlanStatus, parseReview, parseSpec, parseTasks } from './parse.ts'
import { describeStale, staleNotes } from './research.ts'
import type { NoteState } from './research.ts'

export const SKILLS = ['spec', 'clarify', 'plan', 'tasks', 'implement', 'review', 'analyze', 'retro', 'capabilities', 'doctor', 'constitution'] as const
export type SkillName = (typeof SKILLS)[number]

type Need = {
  feature: 'required' | 'optional' | 'none'
  config: string[] // dotted key prefixes shown from capabilities.yml
  commands: boolean // constitution §2
  criteria: boolean // the spec's acceptance criteria with their text
}
const NEEDS: Record<SkillName, Need> = {
  spec: { feature: 'none', config: ['actions.branch'], commands: false, criteria: false },
  clarify: { feature: 'required', config: ['planning.research', 'planning.agents'], commands: false, criteria: true },
  plan: { feature: 'required', config: [], commands: true, criteria: true },
  tasks: { feature: 'required', config: ['actions.commit', 'planning.review'], commands: false, criteria: true },
  implement: { feature: 'required', config: ['implementation.', 'actions.'], commands: true, criteria: false },
  review: { feature: 'required', config: ['review.', 'actions.'], commands: true, criteria: true },
  analyze: { feature: 'required', config: [], commands: false, criteria: false },
  retro: { feature: 'required', config: [], commands: false, criteria: false },
  capabilities: { feature: 'none', config: ['implementation.', 'actions.', 'review.'], commands: true, criteria: false },
  doctor: { feature: 'none', config: [], commands: false, criteria: false },
  constitution: { feature: 'none', config: [], commands: false, criteria: false },
}

export type ContextInput = {
  skill: string
  arg: string // the skill's $ARGUMENTS: a task id for implement, init/check for doctor, a feature for the others
  branch: string
  features: FeatureFiles[]
  capabilities: string | null
  legacyCapabilities: string | null
  constitution: string | null
  template: boolean // specs/template.md exists
  pluginRoot: string
  research?: (slug: string) => string[] // file names in specs/<slug>/research/
  note?: (path: string) => string | null // a research note, by its path from the repository root
  changedSince?: (sha: string, cwd?: string) => string[] | { error: string } // `git diff --name-only <sha>..HEAD`
}

// Skills that read the research notes: each note whose cited files changed since its sha is flagged.
const READS_RESEARCH: string[] = ['clarify', 'plan', 'tasks']

export type FeatureView = {
  slug: string
  dir: string
  branch: string
  epic: string
  title: string
  type: string
  size: string // `**Size:**` S | M | L; '' when not set yet
  research: string[] // files under specs/<slug>/research/, relative to the repository
  stale?: NoteState[] // clarify, plan, tasks: notes whose cited files changed since their sha
  spec: string // status
  plan: string | null // status, null when there is no plan.md
  tasks: Record<string, number> | null // count by status
  review: string | null // verdict, null when there is no review.md
  summary: string
  criteria?: { id: string; done: boolean; text: string }[]
  openQuestions: number
}

export type ContextResult = {
  skill: SkillName
  stop?: string
  features?: { slug: string; branch: string }[] // when the branch has no feature: ask which one
  feature: FeatureView | null
  projects: Project[]
  config: Record<string, ConfigValue>
  generated: string[]
  commands: CommandRow[]
  next?: Exclude<NextResult, { stop: string }> // implement: the open tasks in dependency order
  load: string[] // reference files to read now, absolute
  notes: string[] // what to run before the skill's own steps
}

const LEGACY = 'Run `/sdd:doctor init` to migrate specs/capabilities.md.'

// `--feature` / $ARGUMENTS: a slug, a folder or a file under specs/<slug>/.
function pickFeature(features: FeatureFiles[], arg: string): FeatureFiles | null {
  const m = arg.trim().match(/^(?:specs\/)?([\w.-]+)(?:\/(?:spec|plan|tasks|review)\.md)?\/?$/)
  return m ? (features.find((f) => f.slug === m[1]) ?? null) : null
}

function featureView(f: FeatureFiles, criteria: boolean, research: string[]): FeatureView {
  const spec = f.spec ? parseSpec(f.spec) : null
  const counts: Record<string, number> = {}
  for (const t of f.tasks ? parseTasks(f.tasks) : []) counts[t.status] = (counts[t.status] ?? 0) + 1
  const summary = f.spec ? tidy(findSection(f.spec, 'Summary', 2)?.body ?? '') : ''
  const view: FeatureView = {
    slug: f.slug,
    dir: `specs/${f.slug}`,
    branch: spec?.branch ?? '',
    epic: f.tasks ? parseEpicId(f.tasks) : '',
    title: spec?.title ?? '',
    type: spec?.type ?? '',
    size: spec?.size ?? '',
    research: research.filter((n) => n.endsWith('.md')).sort().map((n) => `specs/${f.slug}/research/${n}`),
    spec: spec?.status ?? '',
    plan: f.plan ? parsePlanStatus(f.plan) : null,
    tasks: f.tasks ? counts : null,
    review: f.review ? (parseReview(f.review) ?? 'no verdict') : null,
    summary,
    openQuestions: spec?.openQuestions ?? 0,
  }
  if (criteria && f.spec) {
    view.criteria = (f.spec.match(/^- \[[ xX]\]\s*AC\d+.*$/gm) ?? []).flatMap((l) => {
      const m = l.match(/^- \[([ xX])\]\s*(AC\d+)\s*[:\-–·]?\s*(.*)$/)
      return m ? [{ id: m[2], done: m[1] !== ' ', text: m[3].trim() }] : []
    })
  }
  return view
}

export function skillContext(input: ContextInput): ContextResult | { error: string } {
  const skill = input.skill as SkillName
  if (!SKILLS.includes(skill)) return { error: `"${input.skill}" is not an SDD skill (${SKILLS.join(', ')})` }
  const need = NEEDS[skill]
  const ref = (p: string) => `${input.pluginRoot}/${p}`
  const caps: Capabilities | null = loadCapabilities(input.capabilities, input.legacyCapabilities)
  const out: ContextResult = { skill, feature: null, projects: caps?.projects ?? [], config: {}, generated: caps ? generatedPaths(caps) : [], commands: [], load: [], notes: [] }
  const stop = (why: string) => ({ ...out, stop: why })

  if (input.capabilities === null && input.legacyCapabilities !== null && skill !== 'doctor') return stop(LEGACY)
  if (caps && caps.errors.length > 0 && skill !== 'doctor') return stop(`specs/capabilities.yml: line ${caps.errors[0].line}: ${caps.errors[0].message}. Fix it or run \`/sdd:doctor check\`.`)

  if (caps) {
    const values = configValues(caps)
    for (const [k, v] of Object.entries(values)) if (need.config.some((p) => (p.endsWith('.') ? k.startsWith(p) : k === p))) out.config[k] = v
  }
  if (need.commands && input.constitution) out.commands = parseCommandTable(input.constitution) ?? []

  // Skills with no feature.
  if (skill === 'spec' && !input.template) return stop('specs/template.md is missing. Run `/sdd:doctor init` first.')
  if (skill === 'constitution' && input.constitution === null) return stop('specs/constitution.md is missing. Run `/sdd:doctor init` first to bootstrap it.')
  if (skill === 'capabilities') {
    if (input.capabilities === null) return stop('specs/capabilities.yml is missing. Run `/sdd:doctor init` first.')
    out.load.push(ref('references/capabilities.md'))
  }
  if (skill === 'doctor' && /^\s*init\b/i.test(input.arg)) out.load.push(ref('skills/doctor/references/init.md'))
  if (need.feature === 'none') return out

  // Skills that work on the feature of this branch (or the one named in the argument).
  const named = skill === 'implement' ? null : input.arg.trim() ? pickFeature(input.features, input.arg) : null
  if (input.arg.trim() && skill !== 'implement' && !named) return { ...stop(`"${input.arg.trim()}" is not a feature under specs/.`), features: list(input.features) }
  const feature = named ?? featureOfBranch(input.features, input.branch)
  if (!feature) return { ...stop(`No specs/*/spec.md has **Branch:** ${input.branch || '(no branch)'}. List the specs and ask which feature.`), features: list(input.features) }
  out.feature = featureView(feature, need.criteria, input.research?.(feature.slug) ?? [])
  if (READS_RESEARCH.includes(skill) && input.note && input.changedSince) {
    const notes = out.feature.research.flatMap((path) => {
      const text = input.note!(path)
      const sibling = out.projects.find((p) => p.repo && path.endsWith(`/codebase-${p.name}.md`))
      return text === null ? [] : [{ path, text, ...(sibling ? { cwd: sibling.path } : {}) }]
    })
    out.feature.stale = staleNotes(notes, input.changedSince)
    if (skill !== 'tasks' && out.feature.stale.length) out.notes.push('Stale research notes: re-run the agent of each one (`sdd research brief <agent>`) before relying on it.')
  }
  const tasks = feature.tasks ? parseTasks(feature.tasks) : []
  const repos = out.projects.filter((p) => p.repo)

  switch (skill) {
    case 'clarify':
      out.load.push(ref('references/research-brief.md'))
      break
    case 'plan':
      if (input.constitution === null) out.notes.push('specs/constitution.md is missing: plan without it and say so, or run `/sdd:doctor init` first.')
      if (feature.plan !== null) out.notes.push(`specs/${feature.slug}/plan.md exists (status ${feature.plan}): read it and update it, do not draft from scratch.`)
      break
    case 'tasks':
      if (feature.plan === null) return stop(`specs/${feature.slug}/plan.md is missing. Run \`/sdd:plan\` first.`)
      if (!out.feature.epic) out.notes.push('No **Epic:** id yet: `sdd epic suggest` gives one.')
      break
    case 'implement': {
      const next = nextTasks({ branch: input.branch, features: input.features, capabilities: input.capabilities, legacyCapabilities: input.legacyCapabilities, arg: input.arg })
      if ('stop' in next) return { ...stop(next.stop), ...(next.features ? { features: next.features } : {}) }
      out.next = next
      if (next.isolation.mode === 'worktree') {
        out.load.push(ref('skills/implement/references/worktree.md'))
        if (next.tasks.length > 1) out.load.push(ref('skills/implement/references/worktree-all.md'))
      }
      if (next.reconcile.length > 0) out.notes.push(`Tasks ${next.reconcile.join(', ')} have a branch or PR: run \`sdd task reconcile --apply\`, then \`sdd context implement\` again.`)
      const siblings = [...new Set(next.tasks.filter((t) => t.repo).map((t) => t.project))]
      if (siblings.length) out.notes.push(`Before the first edit in a sibling repository: \`sdd repo prepare <project>\` (${siblings.join(', ')}).`)
      break
    }
    case 'review': {
      const open = tasks.filter((t) => t.status !== 'review' && t.status !== 'done')
      const waiting = open.filter((t) => t.branch || t.pr)
      if (waiting.length > 0) return stop(`Waiting for merge: ${waiting.map((t) => `${t.id} (${t.pr ? 'PR ' + t.pr : t.branch})`).join(', ')}. Run \`sdd task reconcile --apply\`; a PR still open → wait for its merge.`)
      if (open.length > 0) return stop(`Not every task is review or done: ${open.map((t) => `${t.id} (${t.status})`).join(', ')}. Run \`/sdd:implement\` first.`)
      if (repos.length > 0) out.notes.push(`Sibling repositories (${repos.map((p) => p.name).join(', ')}): \`sdd feature diff\` covers each one on the feature branch; publish commits and opens a PR in every touched repo.`)
      break
    }
    case 'retro':
      if (feature.review === null) return stop('No review.md for this feature. Run `/sdd:review` first.')
      if (input.constitution === null) return stop('specs/constitution.md is missing. Run `/sdd:doctor init` first.')
      break
  }
  return out
}

const list = (features: FeatureFiles[]) => features.filter((f) => f.spec !== null).map((f) => ({ slug: f.slug, branch: parseSpec(f.spec!).branch }))

// The context as the Markdown the skill reads.
export function renderContext(c: ContextResult): string {
  const out: string[] = [`# sdd context: ${c.skill}`]
  if (c.stop) {
    out.push('', `**STOP:** ${c.stop}`)
    if (c.features?.length) out.push('', 'Features:', ...c.features.map((f) => `- ${f.slug} (branch ${f.branch || '?'})`))
    return out.join('\n')
  }
  const f = c.feature
  if (f) {
    const tasks = f.tasks ? Object.entries(f.tasks).map(([s, n]) => `${n} ${s}`).join(', ') || 'none' : 'no tasks.md'
    out.push('', `**Feature:** ${f.title || f.slug} · \`${f.dir}/\` · branch \`${f.branch}\`${f.epic ? ` · epic ${f.epic}` : ''}${f.type ? ` · ${f.type}` : ''}${f.size ? ` · size ${f.size}` : ''}`)
    out.push(`**Status:** spec ${f.spec || '?'} · plan ${f.plan ?? 'none'} · tasks ${tasks} · review ${f.review ?? 'none'}${f.openQuestions ? ` · ${f.openQuestions} open question(s)` : ''}`)
    if (f.summary) out.push(`**Summary:** ${f.summary.replace(/\n+/g, ' ')}`)
    if (f.research.length) {
      const flag = (p: string) => {
        const s = f.stale?.find((x) => x.path === p)
        return s ? ` (${describeStale(s)})` : ''
      }
      out.push(`**Research:** ${f.research.map((p) => `\`${p}\`${flag(p)}`).join(', ')}`)
    }
    if (f.criteria) out.push('', '## Acceptance criteria', ...(f.criteria.length ? f.criteria.map((a) => `- [${a.done ? 'x' : ' '}] ${a.id}: ${a.text}`) : ['- none']))
  }
  if (c.next) {
    const n = c.next
    const iso = n.isolation.mode === 'worktree' ? `worktree (merge ${n.isolation.merge}, parallel ${n.isolation.parallel})` : 'none'
    out.push('', '## Tasks to implement', `Isolation: ${iso}${n.done ? ' · every task is review or done: next is `/sdd:review`' : ''}`)
    for (const t of n.tasks) {
      const state = t.running ? 'running' : t.ready ? 'ready' : `blocked by ${t.blockedBy.join(', ')}`
      out.push(`- ${t.fullId} ${t.title} · ${t.project}${t.repo ? ' (sibling repo)' : ''} · ${t.status} · ${state} · flow \`${t.flow}\`${t.branch ? ` · branch ${t.branch}` : ''}${t.pr ? ` · pr ${t.pr}` : ''}`)
    }
  }
  if (c.projects.length) out.push('', '## Projects', ...c.projects.map((p) => `- ${p.name}: ${[p.kind, `\`${p.path}\``, p.stack].filter(Boolean).join(' · ')}${p.repo ? ' · sibling repo' : ''}`))
  const keys = Object.entries(c.config)
  if (keys.length) out.push('', '## Configuration', ...keys.map(([k, v]) => `- ${k}: \`${v.value || 'null'}\`${v.source === 'default' ? ' (default)' : ''}`))
  if (c.commands.length) {
    out.push('', '## Commands (constitution §2)')
    for (const r of c.commands) {
      const cmds = Object.entries(r.commands).filter(([, v]) => v).map(([k, v]) => `${k} \`${v}\``)
      out.push(`- ${r.project}: ${cmds.join(' · ') || 'none'}`)
    }
  }
  if (c.notes.length) out.push('', '## First', ...c.notes.map((n) => `- ${n}`))
  if (c.load.length) out.push('', '## Read now', ...c.load.map((p) => `- ${p}`))
  return out.join('\n')
}
