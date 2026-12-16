// Checks on tasks.md and on a task branch. `checkTasks` is what /sdd:tasks fixes before it commits
// (and what spec-verifier calls drift); `checkTaskBranch` is the orchestrator's check of a task that
// reported back from its worktree. Pure: git output is handed over by the host.
import { acIds, cycleOf } from './check.ts'
import { fileList, matchesGlob } from './glob.ts'
import { findSection, tidy } from './markdown.ts'
import { hasTaskTrailer } from './merges.ts'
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

const overlaps = (a: string[], b: string[]) => a.some((x) => b.some((y) => x === y || matchesGlob(x, y) || matchesGlob(y, x)))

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

export type BranchInput = {
  fullId: string
  specBranch: string
  branch: string
  containsSpec: boolean // git merge-base --is-ancestor <spec-branch> <branch>
  messages: string[] // every commit of <spec-branch>..<branch>
  files: string[] // git diff --name-only <spec-branch>...<branch>
  taskFiles: string[] // the task's `files:` globs
}

export function checkTaskBranch(b: BranchInput): { ok: boolean; problems: string[]; commits: number; files: string[] } {
  const problems: string[] = []
  if (!b.containsSpec) problems.push(`${b.branch} does not contain ${b.specBranch}: wrong base`)
  if (b.messages.length === 0) problems.push(`${b.branch} has no commit beyond ${b.specBranch}`)
  const bare = b.messages.filter((m) => !hasTaskTrailer(m, b.fullId)).map((m) => m.split('\n')[0])
  if (bare.length) problems.push(`commit(s) without \`Task: ${b.fullId}\`: ${bare.join('; ')}`)
  const specs = b.files.filter((f) => f.startsWith('specs/'))
  if (specs.length) problems.push(`changed under specs/: ${specs.join(', ')}`)
  if (b.taskFiles.length) {
    const outside = b.files.filter((f) => !f.startsWith('specs/') && !b.taskFiles.some((g) => matchesGlob(f, g)))
    if (outside.length) problems.push(`outside the task's files: ${outside.join(', ')}`)
  }
  return { ok: problems.length === 0, problems, commits: b.messages.length, files: b.files }
}
