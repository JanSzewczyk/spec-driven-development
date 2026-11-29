// Checks on tasks.md and on a task branch. `checkTasks` is what /sdd:tasks fixes before it commits
// (and what spec-verifier calls drift); `checkTaskBranch` is the orchestrator's check of a task that
// reported back from its worktree. Pure: git output is handed over by the host.
import { acIds, cycleOf } from './check.ts'
import { fileList, matchesGlob } from './glob.ts'
import { hasTaskTrailer } from './merges.ts'
import { parseTasks } from './parse.ts'
import type { Task } from './parse.ts'
import { taskIdOf } from './tasks-edit.ts'

export type TaskProblem = { kind: 'uncovered-ac' | 'no-ac' | 'unknown-ac' | 'cycle' | 'missing-dependency' | 'overlap'; text: string; tasks: string[] }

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

export function checkTasks(spec: string, tasksText: string): TaskProblem[] {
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
