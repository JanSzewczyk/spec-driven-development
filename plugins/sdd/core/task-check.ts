// Checks on tasks.md and on the changes of a handed-over task. `checkTasks` is what /sdd:tasks fixes
// before it commits (and what spec-verifier calls drift); `checkTaskChanges` is what /sdd:implement
// reads after an implementer reports back. Pure: git output is handed over by the host.
import { acIds, cycleOf } from './check.ts'
import { evidenceRoot } from './evidence.ts'
import { fileList, matchesGlob } from './glob.ts'
import { findSection, tidy } from './markdown.ts'
import { parsePlanFiles, parseTasks } from './parse.ts'
import type { Task } from './parse.ts'
import { taskIdOf } from './tasks-edit.ts'

export type TaskProblem = {
  kind: 'uncovered-ac' | 'no-ac' | 'unknown-ac' | 'cycle' | 'missing-dependency' | 'overlap' | 'unmatched-uses' | 'plan-file-uncovered' | 'no-contract' | 'missing-path'
  text: string
  tasks: string[]
}

// What the checks against plan.md need: its text, and whether a path exists in the repository
// (relative to the spec repo). Without a plan only the tasks.md checks run.
export type PlanInput = { plan: string | null; exists?: (path: string) => boolean }

// Every task `id` depends on, directly or not.
function ancestors(tasks: Task[], id: string): Set<string> {
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const seen = new Set<string>()
  const walk = (x: string) => {
    for (const d of byId.get(x)?.dependsOn.map(taskIdOf) ?? []) if (d && !seen.has(d)) {
      seen.add(d)
      walk(d)
    }
  }
  walk(id)
  return seen
}

export const overlaps = (a: string[], b: string[]) => a.some((x) => b.some((y) => x === y || matchesGlob(x, y) || matchesGlob(y, x)))

// The backticked signatures of `uses:` / `provides:` items, whitespace collapsed. An item without
// backticks counts as a whole, up to a ` — ` comment.
export function signatures(items: string[] | undefined): string[] {
  const norm = (x: string) => x.replace(/\s+/g, ' ').trim()
  return (items ?? []).flatMap((i) => {
    const spans = [...i.matchAll(/`([^`]+)`/g)].map((m) => norm(m[1]))
    return spans.length ? spans : [norm(i.split(/\s[—–]\s/)[0])]
  }).filter(Boolean)
}

export function checkTasks(spec: string, tasksText: string, input: PlanInput = { plan: null }): TaskProblem[] {
  const tasks = parseTasks(tasksText)
  const ids = acIds(spec)
  const out: TaskProblem[] = []
  const covered = new Set(tasks.flatMap((t) => t.acceptance))
  for (const a of ids) if (!covered.has(a)) out.push({ kind: 'uncovered-ac', text: `${a} is served by no task`, tasks: [] })
  for (const t of tasks) {
    if (t.acceptance.length === 0) out.push({ kind: 'no-ac', text: `${t.id} serves no acceptance criterion`, tasks: [t.id] })
    for (const a of t.acceptance) if (ids.length && !ids.includes(a)) out.push({ kind: 'unknown-ac', text: `${t.id}: ${a} is not in spec.md`, tasks: [t.id] })
    for (const d of t.dependsOn.map(taskIdOf)) if (d && !tasks.some((o) => o.id === d)) out.push({ kind: 'missing-dependency', text: `${t.id} depends on ${d}, which does not exist`, tasks: [t.id] })
  }
  const cycle = cycleOf(tasks.map((t) => ({ ...t, dependsOn: t.dependsOn.map(taskIdOf) })))
  if (cycle) out.push({ kind: 'cycle', text: `dependency cycle ${cycle.join(' → ')}`, tasks: [...new Set(cycle)] })
  const deps = new Map(tasks.map((t) => [t.id, ancestors(tasks, t.id)]))
  for (let i = 0; i < tasks.length; i++) {
    for (let j = i + 1; j < tasks.length; j++) {
      const [a, b] = [tasks[i], tasks[j]]
      if (deps.get(a.id)!.has(b.id) || deps.get(b.id)!.has(a.id)) continue
      if (overlaps(fileList(a.files), fileList(b.files))) out.push({ kind: 'overlap', text: `${a.id} and ${b.id} are independent but their files overlap: add a depends_on or split the files`, tasks: [a.id, b.id] })
    }
  }
  for (const t of tasks) {
    const own = new Set(signatures(t.provides))
    for (const sig of signatures(t.uses)) {
      if (own.has(sig)) continue
      const from = tasks.filter((o) => o.id !== t.id && signatures(o.provides).includes(sig)).map((o) => o.id)
      if (from.length === 0) out.push({ kind: 'unmatched-uses', text: `${t.id} uses \`${sig}\`, which no task provides with that signature`, tasks: [t.id] })
      else if (!from.some((id) => deps.get(t.id)!.has(id))) out.push({ kind: 'unmatched-uses', text: `${t.id} uses \`${sig}\` from ${from.join(', ')} but does not depend on it: add a depends_on`, tasks: [t.id, ...from] })
    }
  }
  if (input.plan) out.push(...checkPlan(input.plan, tasks, input.exists))
  return out
}

// plan.md against tasks.md: every planned file has a task, a change across projects has its
// contract in the plan, and a file the plan does not mark `(new)` exists. The last check runs only
// once the plan marks new files at all (plans written before the marker list every file bare).
function checkPlan(plan: string, tasks: Task[], exists?: (path: string) => boolean): TaskProblem[] {
  const out: TaskProblem[] = []
  const files = parsePlanFiles(plan)
  const variants = (f: { path: string; projectPath: string }) => {
    const p = f.projectPath.replace(/\/$/, '')
    return p && p !== '.' && !f.path.startsWith(p + '/') ? [f.path, p + '/' + f.path] : [f.path]
  }
  for (const f of files) {
    const paths = variants(f)
    if (!tasks.some((t) => fileList(t.files).some((g) => paths.some((p) => p === g || matchesGlob(p, g))))) {
      out.push({ kind: 'plan-file-uncovered', text: `\`${f.path}\` is in the plan's change list but in no task's files`, tasks: [] })
    }
  }
  const projects = new Set(tasks.map((t) => t.project).filter(Boolean))
  const contracts = findSection(plan, 'Contracts', 2)
  if (projects.size >= 2 && !(contracts && tidy(contracts.body))) {
    out.push({ kind: 'no-contract', text: `tasks span ${[...projects].join(', ')} but plan.md has no \`## Contracts\`: state what they share, or say there is nothing`, tasks: [] })
  }
  if (exists && files.some((f) => f.isNew)) {
    for (const f of files) {
      if (f.isNew || /[*?{]/.test(f.path)) continue
      if (!variants(f).some(exists)) out.push({ kind: 'missing-path', text: `\`${f.path}\` does not exist: mark it \`(new)\` in the plan or fix the path`, tasks: [] })
    }
  }
  return out
}

export type ChangesInput = {
  slug: string
  files: string[] // changed and untracked files, relative to the spec repo
  tasks: { id: string; files: string[] }[] // the tasks handed over, with their `files:` globs
  commits: string[] // commits made since the hand-over started: the implementer must make none
  generated: string[]
}
export type TaskChanges = {
  ok: boolean // no commit and nothing changed under specs/ by an implementer
  problems: string[]
  tasks: { id: string; files: string[] }[] // each task's own changed files
  outside: string[] // changed files in no task's `files:` (tests often are): judge them
}

// The documents the orchestrating session itself edits while tasks run.
const sessionDocs = (slug: string) => ['spec.md', 'plan.md', 'tasks.md', 'review.md'].map((d) => `specs/${slug}/${d}`)

export function checkTaskChanges(c: ChangesInput): TaskChanges {
  const problems: string[] = []
  if (c.commits.length) problems.push(`commit(s) made during the hand-over: ${c.commits.join('; ')}`)
  const docs = sessionDocs(c.slug)
  // The reports of an earlier review run wait there for a READY one.
  const specs = c.files.filter((f) => f.startsWith('specs/') && !docs.includes(f) && !f.startsWith(evidenceRoot(c.slug) + '/'))
  if (specs.length) problems.push(`changed under specs/: ${specs.join(', ')}`)
  const code = c.files.filter((f) => !f.startsWith('specs/') && !c.generated.some((g) => matchesGlob(f, g)))
  const tasks = c.tasks.map((t) => ({ id: t.id, files: code.filter((f) => t.files.some((g) => matchesGlob(f, g))) }))
  const outside = code.filter((f) => !tasks.some((t) => t.files.includes(f)))
  return { ok: problems.length === 0, problems, tasks, outside }
}
