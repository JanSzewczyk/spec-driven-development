// The reports and evidence of a review run, under specs/<slug>/review/run-<n>/: which file each agent
// gets (`sdd review run`), and moving evidence an agent left in a temp folder next to its report
// (`sdd review collect`). Pure: the host lists, copies and writes files.
import { overrides, reviewChecks, section, text } from './capabilities.ts'
import type { Capabilities } from './capabilities.ts'
import { REVIEW_DEFAULTS } from './formats.ts'

export const evidenceRoot = (slug: string) => `specs/${slug}/review`
export const runDir = (slug: string, run: number) => `${evidenceRoot(slug)}/run-${run}`

// The run numbers among the names of specs/<slug>/review/, ascending.
export const runNumbers = (names: string[]) => names.flatMap((n) => n.match(/^run-(\d+)$/)?.slice(1).map(Number) ?? []).sort((a, b) => a - b)

export type RunAgent = {
  agent: string // subagent_type
  role: 'verifier' | 'audit' | 'check'
  report: string // where the session writes its report
  folder: string // where the agent saves screenshots and other evidence
}

const IMAGES = ['png', 'jpg', 'jpeg', 'webp', 'gif']
const EVIDENCE = [...IMAGES, 'webm', 'mp4', 'yml', 'yaml', 'json', 'txt', 'log', 'html', 'zip']
const hasExt = (path: string, exts: string[]) => exts.includes(path.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase() ?? '')

// spec-verifier, the audit agents and the extra checks. A check gets a folder of its own; the others
// return text, so their report is one file. Two agents with the same last name keep their plugin's.
export function runAgents(caps: Capabilities | null, dir: string): RunAgent[] {
  const agentsOf = (values: string[]) => values.filter((v) => v.startsWith('agent:')).map((v) => v.slice('agent:'.length).trim())
  const audits = caps ? agentsOf([text(section(caps, 'review').default), ...overrides(caps, 'review').map(([, v]) => v)]) : []
  const checks = caps ? agentsOf(reviewChecks(caps)) : []
  const roles = new Map<string, RunAgent['role']>([['sdd:spec-verifier', 'verifier']])
  for (const a of audits) if (!roles.has(a)) roles.set(a, 'audit')
  for (const a of checks) roles.set(a, 'check')
  const last = (a: string) => a.split(':').pop()!
  return [...roles].map(([agent, role]) => {
    const unique = [...roles.keys()].filter((o) => last(o) === last(agent)).length === 1
    const name = (unique ? last(agent) : agent).replace(/[^\w.-]+/g, '-')
    return { agent, role, report: role === 'check' ? `${dir}/${name}/report.md` : `${dir}/${name}.md`, folder: `${dir}/${name}` }
  })
}

export const evidenceMode = (caps: Capabilities | null) => (caps && text(section(caps, 'review').evidence)) || REVIEW_DEFAULTS.evidence

// specs/<slug>/review/.gitignore: git, and every tool that asks it, sees the reports only; with
// `all` also the images of the given run. Videos, traces and logs are never committed.
export function evidenceIgnore(mode: string, run: number): string {
  return [
    `# Written by \`sdd review run\` (review.evidence: ${mode}): reports are committed, ${mode === 'all' ? 'images only of the last run' : 'screenshots and other evidence stay local'}.`,
    '*',
    '!*/',
    '!.gitignore',
    '!*.md',
    ...(mode === 'all' ? IMAGES.map((e) => `!/run-${run}/**/*.${e}`) : []),
    '',
  ].join('\n')
}

export const reportHeader = (agent: string, run: number, date: string, sha: string | null, dirty: boolean) =>
  `<!-- ${agent} · run ${run} · ${date}${sha ? ` · ${sha}${dirty ? ' + uncommitted changes' : ''}` : ''} -->`

export type RunPlan = { run: number; dir: string; evidence: string; agents: (RunAgent & { header: string })[]; previous: string | null }

export function renderRun(p: RunPlan): string {
  return [
    `# Review run ${p.run}`,
    '',
    `**Folder:** \`${p.dir}/\` · in git: ${p.evidence === 'all' ? "reports and this run's images" : 'reports only'}${p.previous ? ` · previous: \`${p.previous}/\`` : ''}`,
    '',
    'Write each report verbatim under its first line. A `check` gets its evidence folder in its prompt.',
    ...p.agents.flatMap((a) => ['', `## ${a.agent} (${a.role})`, `- Report: \`${a.report}\``, ...(a.role === 'check' ? [`- Evidence folder: \`${a.folder}/\``] : []), `- First line: \`${a.header}\``]),
  ].join('\n')
}

// ---------- collect ----------

export type CollectInput = {
  root: string // absolute path of the repository
  dir: string // specs/<slug>/review/run-<n>
  report: string // the report's path, inside `dir`
  text: string
  exists: (path: string) => boolean // absolute, or relative to the repository
  files: (dir: string) => string[] | null // the file names directly in a folder; null: not a folder
}
export type Collected = { text: string; copies: { from: string; to: string }[]; missing: string[] }

// Only a temp folder is read: a report must not be able to pull any other file into the repository.
const TEMP = /(?:file:\/\/|(?<![\w/.~-]))((?:\/private)?\/(?:tmp|var\/tmp|var\/folders)\/[^\s`"'()[\]<>|,;*]+)/g

export function collectEvidence(c: CollectInput): Collected {
  const reportDir = c.report.slice(0, c.report.lastIndexOf('/'))
  const own = c.report.endsWith('/report.md')
  const folder = own ? reportDir : c.report.replace(/\.md$/, '')
  const link = own ? '' : folder.slice(reportDir.length + 1) + '/' // from the report to its evidence folder
  const copies = new Map<string, string>() // source → file name in the evidence folder
  const missing = new Set<string>()

  // A path into this run, absolute or from the repository root, becomes relative to the report.
  const up = own ? '../' : ''
  let out = c.text
  for (const prefix of [`${c.root}/${folder}/`, `${folder}/`]) out = out.split(prefix).join(link)
  for (const prefix of [`${c.root}/${c.dir}/`, `${c.dir}/`]) out = out.split(prefix).join(up)

  const take = (from: string): string => {
    const known = copies.get(from)
    if (known) return known
    const base = from.split('/').pop()!
    const used = (n: string) => [...copies.values()].includes(n) || c.exists(`${folder}/${n}`)
    let name = base
    for (let i = 2; used(name); i++) name = `${i}-${base}`
    copies.set(from, name)
    return name
  }
  out = out.replace(TEMP, (whole, found: string) => {
    if (found.startsWith(c.root + '/')) return whole // the repository itself lives in a temp folder
    const tail = found.match(/[.:]+$/)?.[0] ?? ''
    const path = found.slice(0, found.length - tail.length)
    if (path.split('/').includes('..')) return whole
    const inside = c.files(path.replace(/\/$/, ''))
    if (inside) {
      for (const f of inside) if (hasExt(f, EVIDENCE)) take(`${path.replace(/\/$/, '')}/${f}`)
      return (link || './') + tail
    }
    if (!c.exists(path)) {
      missing.add(path)
      return whole
    }
    return hasExt(path, EVIDENCE) ? link + take(path) + tail : whole
  })
  for (const m of out.matchAll(/\]\(([^)\s]+)\)/g)) {
    const target = m[1]
    if (/^[a-z]+:|^[/#]/i.test(target) || !hasExt(target, EVIDENCE)) continue
    const name = target.replace(/^\.\//, '')
    const copied = name.startsWith(link) && [...copies.values()].includes(name.slice(link.length))
    if (!copied && !c.exists(`${reportDir}/${name}`)) missing.add(target)
  }
  return { text: out, copies: [...copies].map(([from, name]) => ({ from, to: `${folder}/${name}` })), missing: [...missing] }
}
