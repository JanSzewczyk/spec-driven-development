// Which tasks `/sdd:implement` works on next: the feature of the current branch, its epic, the
// tasks in dependency order with what blocks each and who writes its code and tests, and the wave:
// the independent tasks that can be implemented at the same time in one working tree.
// Pure: takes already-read files. No mods API in here.
import { implementationSettings, loadCapabilities, rolesOf } from './capabilities.ts'
import type { ImplementationSettings } from './capabilities.ts'
import type { FeatureFiles } from './features.ts'
import { fileList } from './glob.ts'
import { parseEpicId, parseSpec, parseTasks } from './parse.ts'
import type { Task } from './parse.ts'
import { overlaps } from './task-check.ts'
import { taskIdOf } from './tasks-edit.ts'

export type NextInput = {
  branch: string // git branch --show-current
  features: FeatureFiles[]
  capabilities: string | null // specs/capabilities.yml
  legacyCapabilities: string | null // specs/capabilities.md, read only when the YAML file is absent
  arg: string // '' or 'all': every open task; otherwise one task id
}
export type NextTask = {
  id: string
  fullId: string // <EPIC>-T<n>
  title: string
  status: string
  project: string
  repo: boolean // the project is a sibling repository
  code: string // skill:<name> | agent:<name> | command:<shell> | in-session
  tests: string // skill:<name> | agent:<name> | command:<shell> | none
  files: string[]
  dependsOn: string[]
  blockedBy: string[] // dependencies not yet review|done
  ready: boolean // can be handed over now
}
export type NextResult =
  | { stop: string; features?: { slug: string; branch: string }[] }
  | {
      feature: { slug: string; branch: string; epic: string; dir: string }
      settings: ImplementationSettings
      tasks: NextTask[] // the open tasks asked for, in dependency order
      wave: string[] // ids of the tasks to hand over together now; one id: that task alone
      done: boolean // nothing left to implement: next is /sdd:review
    }

const FINISHED = ['review', 'done']

// Files several tasks reach without listing them: a task that touches one runs alone.
const SHARED = [
  /(^|\/)(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|pnpm-workspace\.yaml)$/,
  /(^|\/)(pyproject\.toml|uv\.lock|poetry\.lock|Pipfile(\.lock)?|requirements[\w.-]*\.txt)$/,
  /(^|\/)(Cargo\.(toml|lock)|go\.(mod|sum)|composer\.(json|lock)|Gemfile(\.lock)?|Podfile(\.lock)?|pubspec\.(yaml|lock)|pom\.xml|[\w.-]+\.gradle(\.kts)?)$/,
  /(^|\/)([\w.-]+\.config\.[cm]?[jt]s|tsconfig[\w.-]*\.json|\.env[\w.-]*|Dockerfile|docker-compose[\w.-]*\.ya?ml)$/,
  /(^|\/)(migrations|alembic|\.github)(\/|$)/,
]

const isAgent = (v: string) => v.startsWith('agent:')

// Why a task cannot share a wave; null when it can.
export function aloneBecause(t: Pick<NextTask, 'files' | 'code' | 'tests'>): string | null {
  if (t.files.length === 0) return 'no files:'
  const shared = t.files.find((f) => SHARED.some((re) => re.test(f)))
  if (shared) return 'touches ' + shared
  if (!isAgent(t.code) || (t.tests !== 'none' && !isAgent(t.tests))) return 'not implemented by agents'
  return null
}

// The first ready task, then every later one whose files are its own, up to `parallel`. Tasks already
// in progress come first and are not mixed with new ones: their changes are in the tree.
export function waveOf(tasks: NextTask[], parallel: number): string[] {
  const ready = tasks.filter((t) => t.ready)
  const started = ready.filter((t) => t.status === 'in-progress')
  const pool = started.length ? started : ready
  if (pool.length === 0) return []
  const wave = [pool[0]]
  if (aloneBecause(pool[0])) return [pool[0].id]
  for (const t of pool.slice(1)) {
    if (wave.length >= parallel) break
    if (!aloneBecause(t) && !wave.some((w) => overlaps(w.files, t.files))) wave.push(t)
  }
  return wave.map((t) => t.id)
}

// Dependency order, keeping the file order among tasks that do not depend on each other; null on a cycle.
function ordered<T extends { id: string; dependsOn: string[] }>(tasks: T[]): T[] | null {
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const out: T[] = []
  const state = new Map<string, 'visiting' | 'done'>()
  const visit = (t: T): boolean => {
    const s = state.get(t.id)
    if (s === 'done') return true
    if (s === 'visiting') return false
    state.set(t.id, 'visiting')
    for (const d of t.dependsOn) {
      const dep = byId.get(taskIdOf(d))
      if (dep && !visit(dep)) return false
    }
    state.set(t.id, 'done')
    out.push(t)
    return true
  }
  for (const t of tasks) if (!visit(t)) return null
  return out
}

// Older versions ran a task on its own branch and wrote `branch:` / `pr:`: its work may be there.
export function leftoverStop(tasks: Task[]): string | null {
  const open = tasks.filter((t) => (t.branch || t.pr) && !FINISHED.includes(t.status))
  if (open.length === 0) return null
  const list = open.map((t) => `${t.id} (${t.pr ? 'pr ' + t.pr : 'branch ' + t.branch})`).join(', ')
  return `${list} has work on a task branch from an older version. Merge it into this branch and run \`sdd task status <id> review\`, or delete its \`branch:\` / \`pr:\` line to implement it again.`
}

export function nextTasks(input: NextInput): NextResult {
  if (input.capabilities === null && input.legacyCapabilities !== null) return { stop: 'Run `/sdd:doctor init` to migrate specs/capabilities.md.' }
  const caps = loadCapabilities(input.capabilities, null)
  if (caps && caps.errors.length > 0) return { stop: `specs/capabilities.yml: line ${caps.errors[0].line}: ${caps.errors[0].message}. Fix it or run \`/sdd:doctor check\`.` }

  const feature = input.features.find((f) => f.spec !== null && parseSpec(f.spec).branch === input.branch)
  if (!feature) {
    return {
      stop: `No specs/*/spec.md has **Branch:** ${input.branch || '(no branch)'}. List the specs and ask which feature to implement.`,
      features: input.features.filter((f) => f.spec !== null).map((f) => ({ slug: f.slug, branch: parseSpec(f.spec!).branch })),
    }
  }
  if (feature.tasks === null) return { stop: `specs/${feature.slug}/tasks.md is missing. Run \`/sdd:tasks\`.` }
  const epic = parseEpicId(feature.tasks)
  if (!epic) return { stop: 'Run `/sdd:tasks` (or `/sdd:doctor init`) to assign an epic id.' }

  const settings = implementationSettings(caps)
  const repos = new Set((caps?.projects ?? []).filter((p) => p.repo).map((p) => p.name))
  const all = parseTasks(feature.tasks)
  const sorted = ordered(all)
  if (!sorted) return { stop: 'tasks.md has a dependency cycle. Fix `depends_on` or re-run `/sdd:tasks`.' }
  const statusOf = new Map(all.map((t) => [t.id, t.status]))
  const view = (t: Task): NextTask => {
    const blockedBy = t.dependsOn.map(taskIdOf).filter((d) => d && !FINISHED.includes(statusOf.get(d) ?? ''))
    const roles = rolesOf(caps, t.project)
    return {
      id: t.id,
      fullId: `${epic}-${t.id}`,
      title: t.title,
      status: t.status,
      project: t.project,
      repo: repos.has(t.project),
      code: roles.code,
      tests: t.tests === 'none' ? 'none' : roles.tests,
      files: fileList(t.files),
      dependsOn: t.dependsOn.map(taskIdOf).filter(Boolean),
      blockedBy,
      ready: !FINISHED.includes(t.status) && blockedBy.length === 0,
    }
  }

  const arg = input.arg.trim()
  let picked: NextTask[]
  if (arg === '' || arg.toLowerCase() === 'all') {
    const stop = leftoverStop(all)
    if (stop) return { stop }
    picked = sorted.filter((t) => !FINISHED.includes(t.status)).map(view)
  } else {
    const id = taskIdOf(arg)
    const task = all.find((t) => t.id === id)
    if (!task) return { stop: `"${arg}" is not a task in specs/${feature.slug}/tasks.md (ids: ${all.map((t) => t.id).join(', ') || 'none'}).` }
    const stop = leftoverStop([task])
    if (stop) return { stop }
    const v = view(task)
    if (v.blockedBy.length > 0) return { stop: `${v.fullId} waits for ${v.blockedBy.join(', ')} (not review or done yet).` }
    picked = [v]
  }

  return {
    feature: { slug: feature.slug, branch: input.branch, epic, dir: `specs/${feature.slug}` },
    settings,
    tasks: picked,
    wave: arg !== '' && arg.toLowerCase() !== 'all' ? [picked[0].id] : waveOf(picked, settings.parallel),
    done: all.every((t) => FINISHED.includes(t.status)),
  }
}
