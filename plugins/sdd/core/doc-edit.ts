// Fixed-shape edits of the SDD documents: the task graph in tasks.md, a new spec.md from the template,
// AC checkboxes, accepted review blockers and a WHAT NOT TO DO entry. Text in, text out; every other
// line stays as written. Pure.
import { numberedSection, findSection, rulesOf } from './markdown.ts'
import { parseReviewDetail, parseTasks } from './parse.ts'
import type { Task } from './parse.ts'
import { taskIdOf } from './tasks-edit.ts'

// ---------- tasks.md: ## Flow and Order: ----------

// Waves: a task goes in the first wave after all its dependencies; null on a cycle.
export function waves(tasks: Task[]): string[][] | null {
  const level = new Map<string, number>()
  const ids = new Set(tasks.map((t) => t.id))
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const visiting = new Set<string>()
  const of = (id: string): number | null => {
    if (level.has(id)) return level.get(id)!
    if (visiting.has(id)) return null
    visiting.add(id)
    let l = 0
    for (const d of byId.get(id)!.dependsOn.map(taskIdOf).filter((x) => ids.has(x))) {
      const dl = of(d)
      if (dl === null) return null
      l = Math.max(l, dl + 1)
    }
    visiting.delete(id)
    level.set(id, l)
    return l
  }
  for (const t of tasks) if (of(t.id) === null) return null
  const out: string[][] = []
  for (const t of tasks) (out[level.get(t.id)!] ??= []).push(t.id)
  return out.filter(Boolean)
}

// A node label: the whole title up to 60 characters, else cut at a word with `…`.
const short = (title: string) => {
  const t = title.replace(/"/g, "'").replace(/\s+/g, ' ')
  if (t.length <= 60) return t
  const cut = t.slice(0, 60)
  return cut.slice(0, cut.lastIndexOf(' ') > 30 ? cut.lastIndexOf(' ') : 60) + '…'
}

export function taskGraph(text: string): { ok: true; text: string; order: string } | { ok: false; error: string } {
  const tasks = parseTasks(text)
  if (tasks.length === 0) return { ok: false, error: 'tasks.md has no `### T<n>:` task' }
  const w = waves(tasks)
  if (!w) return { ok: false, error: 'tasks.md has a dependency cycle: fix `depends_on` first (`sdd task check`)' }
  const order = 'Order: ' + w.map((ids) => ids.join(' ∥ ')).join(' → ')
  const node = (t: Task) => `${t.id}["${t.id} ${short(t.title)}"]`
  const ids = new Set(tasks.map((t) => t.id))
  const edges: string[] = []
  const linked = new Set<string>()
  const named = new Set<string>()
  const ref = (t: Task) => {
    if (named.has(t.id)) return t.id
    named.add(t.id)
    return node(t)
  }
  const byId = new Map(tasks.map((t) => [t.id, t]))
  for (const t of tasks) {
    for (const d of t.dependsOn.map(taskIdOf).filter((x) => ids.has(x))) {
      edges.push(`  ${ref(byId.get(d)!)} --> ${ref(t)}`)
      linked.add(d).add(t.id)
    }
  }
  const bare = tasks.filter((t) => !linked.has(t.id)).map((t) => `  ${node(t)}`)
  const flow = ['## Flow', '', '```mermaid', 'flowchart LR', ...edges, ...bare, '```', '']

  let lines = text.split('\n')
  const start = lines.findIndex((l) => /^##\s+Flow\s*$/.test(l))
  if (start >= 0) {
    let end = start + 1
    while (end < lines.length && !/^#{1,6}\s/.test(lines[end]) && !/^Order:/.test(lines[end])) end++
    lines.splice(start, end - start, ...flow)
  } else {
    const first = lines.findIndex((l, i) => i > 0 && /^##\s/.test(l))
    const at = first >= 0 ? first : lines.findIndex((l) => /^###\s+T\d+/.test(l))
    lines.splice(at >= 0 ? at : lines.length, 0, ...flow)
  }
  const o = lines.findIndex((l) => /^Order:/.test(l))
  if (o >= 0) lines[o] = order
  else {
    while (lines.length && lines[lines.length - 1].trim() === '') lines.pop()
    lines.push('', order, '')
  }
  return { ok: true, text: lines.join('\n'), order }
}

// ---------- spec.md ----------

export const TYPES = ['feat', 'fix', 'chore', 'refactor', 'docs']

// `feat/user-login` → user-login; a name without `/` is its own slug.
export function slugOfBranch(branch: string): string {
  const rest = branch.includes('/') ? branch.slice(branch.indexOf('/') + 1) : branch
  return rest.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50)
}
export const slugOf = (description: string) => description.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50)
export const titleCase = (s: string) => s.trim().replace(/\s+/g, ' ').replace(/(^|\s)(\p{Ll})/gu, (_, sp, c) => sp + c.toUpperCase())

export function newSpec(template: string, v: { title: string; slug: string; type: string; author: string; date: string; branch: string }): string {
  return template
    .replace(/\{\{feature_title\}\}/g, () => v.title)
    .replace(/\{\{feature_slug\}\}/g, () => v.slug)
    .replace(/\{\{type\}\}/g, () => v.type)
    .replace(/\{\{author\}\}/g, () => v.author)
    .replace(/\{\{date\}\}/g, () => v.date)
    .replace(/^\*\*Branch:\*\*.*$/m, () => `**Branch:** ${v.branch}`)
}

// `**Size:** S | M | L`: how much research and review the feature gets. Replaces the value (a
// trailing comment stays) or adds the line after `**Type:**` (else `**Status:**`, else `**Branch:**`).
export const SIZES = ['S', 'M', 'L']

export function setSpecSize(spec: string, size: string): { ok: true; text: string; from: string } | { ok: false; error: string } {
  const to = size.toUpperCase()
  if (!SIZES.includes(to)) return { ok: false, error: `"${size}" is not a size (${SIZES.join(' | ')}); XL means split the spec` }
  const line = /^\*\*Size:\*\*[ \t]*([^\s<][^<]*?)?[ \t]*(<!--.*)?$/m
  const m = spec.match(line)
  if (m) return { ok: true, text: spec.replace(line, () => `**Size:** ${to}` + (m[2] ? '  ' + m[2] : '')), from: (m[1] ?? '').trim() }
  const lines = spec.split('\n')
  const at = ['Type', 'Status', 'Branch'].map((k) => lines.findIndex((l) => l.startsWith(`**${k}:**`))).find((i) => i >= 0)
  if (at === undefined) return { ok: false, error: 'spec.md has no **Type:**, **Status:** or **Branch:** line to put **Size:** after' }
  lines.splice(at + 1, 0, `**Size:** ${to}  <!-- S | M | L: how much research and plan review /sdd:clarify, /sdd:plan and /sdd:tasks run -->`)
  return { ok: true, text: lines.join('\n'), from: '' }
}

// ---------- AC checkboxes ----------

export function tickCriteria(spec: string, tick: string[], untick: string[]): { ok: true; text: string; ticked: string[]; unticked: string[] } | { ok: false; error: string } {
  const seen = new Set<string>()
  const out = spec.split('\n').map((l) => {
    const m = l.match(/^(- \[)([ xX])(\]\s*)(AC\d+)\b(.*)$/)
    if (!m) return l
    seen.add(m[4])
    if (tick.includes(m[4])) return m[1] + 'x' + m[3] + m[4] + m[5]
    if (untick.includes(m[4])) return m[1] + ' ' + m[3] + m[4] + m[5]
    return l
  })
  const unknown = [...tick, ...untick].filter((id) => !seen.has(id))
  if (unknown.length) return { ok: false, error: `not in spec.md: ${unknown.join(', ')}` }
  return { ok: true, text: out.join('\n'), ticked: tick, unticked: untick }
}

// ---------- review.md: accept blockers ----------

// Moves the chosen blockers (1-based, as `sdd review show` numbers them; all when `which` is 'all')
// to `## Accepted` with the reason; when no blocker is left the verdict becomes READY. A must-fix
// blocker cannot be accepted.
export function acceptBlockers(review: string, which: number[] | 'all', reason: string): { ok: true; text: string; accepted: string[]; ready: boolean } | { ok: false; error: string } {
  if (!reason.trim()) return { ok: false, error: 'give the user\'s reason: --reason "<why>"' }
  const lines = review.split('\n')
  const start = lines.findIndex((l) => /^##\s+Blockers/i.test(l))
  if (start < 0) return { ok: false, error: 'review.md has no `## Blockers` section' }
  let end = start + 1
  while (end < lines.length && !/^##\s/.test(lines[end])) end++
  const items = lines.map((l, i) => ({ l, i })).filter(({ l, i }) => i > start && i < end && /^[-*]\s+(must fix|acceptable):/i.test(l))
  const picked = which === 'all' ? items.map((_, n) => n + 1) : which
  const bad = picked.filter((n) => n < 1 || n > items.length)
  if (bad.length) return { ok: false, error: `no blocker ${bad.join(', ')} (there are ${items.length})` }
  const chosen = picked.map((n) => items[n - 1])
  const must = chosen.filter(({ l }) => /^[-*]\s+must fix:/i.test(l))
  if (must.length) return { ok: false, error: `must-fix blockers cannot be accepted: ${must.map(({ l }) => l.replace(/^[-*]\s+/, '')).join('; ')}` }
  const texts = chosen.map(({ l }) => l.replace(/^[-*]\s+acceptable:\s*/i, '').trim())
  const drop = new Set(chosen.map(({ i }) => i))
  const kept = lines.filter((_, i) => !drop.has(i))
  const left = items.length - chosen.length
  if (left === 0) {
    const s = kept.findIndex((l) => /^##\s+Blockers/i.test(l))
    let e = s + 1
    while (e < kept.length && !/^##\s/.test(kept[e])) e++
    const body = kept.slice(s + 1, e).filter((l) => l.trim() !== '')
    kept.splice(s + 1, e - (s + 1), '', ...(body.length ? body : ['- none']), '')
  }
  const acc = kept.findIndex((l) => /^##\s+Accepted/i.test(l))
  const entries = texts.map((t) => `- ${t} — accepted: ${reason.trim()}`)
  if (acc >= 0) {
    let at = acc + 1
    while (at < kept.length && !/^##\s/.test(kept[at])) at++
    while (at > acc + 1 && kept[at - 1].trim() === '') at--
    kept.splice(at, 0, ...(at === acc + 1 ? ['', ...entries] : entries))
  } else {
    while (kept.length && kept[kept.length - 1].trim() === '') kept.pop()
    kept.push('', '## Accepted', '', ...entries, '')
  }
  let text = kept.join('\n')
  const ready = left === 0
  if (ready) {
    if (/^\*\*Verdict:\*\*/m.test(text)) text = text.replace(/^(\*\*Verdict:\*\*\s*).*$/m, '$1READY')
    else text = text.replace(/^(\W*Verdict\W*:\W*)(NOT[-_\s]?READY|NO[-_\s]?GO)/im, '$1READY')
  }
  if (ready && parseReviewDetail(text).verdict !== 'READY') return { ok: false, error: 'could not set the verdict to READY: review.md has no Verdict line' }
  return { ok: true, text, accepted: texts, ready }
}

// ---------- constitution §5 ----------

export function addRule(constitution: string, rule: { title: string; why: string; incident: string }): { ok: true; text: string; title: string } | { ok: false; error: string } {
  const five = numberedSection(constitution, 5) ?? findSection(constitution, 'WHAT NOT TO DO', 2)
  if (!five) return { ok: false, error: 'specs/constitution.md has no §5 WHAT NOT TO DO section' }
  if (!rule.why.trim()) return { ok: false, error: 'a rule needs its **Why:** from review.md or the user; never invent one' }
  const title = /^DO NOT\b/i.test(rule.title.trim()) ? rule.title.trim().replace(/^do not/i, 'DO NOT') : `DO NOT ${rule.title.trim()}`
  if (rulesOf(constitution).some((r) => r.title.replace(/[`*]/g, '').toLowerCase() === title.replace(/[`*]/g, '').toLowerCase())) return { ok: false, error: `§5 already has "${title}"` }
  const lines = constitution.split('\n')
  const head = lines.findIndex((l) => /^##\s/.test(l) && l.replace(/^##\s+/, '').trim() === five.title.trim())
  let end = head + 1
  while (end < lines.length && !/^##\s/.test(lines[end])) end++
  let at = end
  while (at > head + 1 && (lines[at - 1].trim() === '' || /^---\s*$/.test(lines[at - 1]))) at--
  const entry = ['', `### ${title}`, '', `**Why:** ${rule.why.trim()}`, ...(rule.incident.trim() ? ['', `**Incident:** ${rule.incident.trim()}`] : [])]
  lines.splice(at, 0, ...entry)
  return { ok: true, text: lines.join('\n'), title }
}
