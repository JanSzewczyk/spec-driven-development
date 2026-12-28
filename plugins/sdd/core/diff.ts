// The feature diff (`sdd feature diff`; by hand: references/manual.md): per repository, the files changed since the merge
// base with the default branch (the stack parent of a stacked branch), committed, uncommitted and untracked, minus the generated globs, each
// with the project and the tasks it belongs to. Pure: the host runs git and hands the output over.
import type { Project } from './capabilities.ts'
import { fileList, matchesAny } from './glob.ts'
import type { Task } from './parse.ts'

export type ChangedFile = { path: string; status: string; project: string; tasks: string[] }
export type RepoDiff = {
  name: string // `spec repo` or the sibling project's name
  path: string // `.` or `../mobile-app`
  base: string // merge-base commit
  defaultBranch: string // what the base is measured against: the default branch, --base or the stack parent
  stacked: boolean // `defaultBranch` is the branch's stack-parent: the PR targets it
  files: ChangedFile[]
  excluded: number // files left out: the generated globs, the review runs' reports
  diff: string // the git command that shows the patch
}

// `git symbolic-ref --short refs/remotes/origin/HEAD` (origin/main) → main; else the first of main / master that exists.
export function defaultBranchOf(symbolic: string | null, has: (b: string) => boolean): string | null {
  const s = symbolic?.trim()
  if (s) return s.replace(/^origin\//, '')
  return ['main', 'master', 'trunk', 'develop'].find(has) ?? null
}

// `git diff --name-status` lines → [status, path]; a rename keeps the new path.
export function parseNameStatus(out: string): [string, string][] {
  return out
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((l) => {
      const parts = l.split('\t')
      return [parts[0].charAt(0), parts[parts.length - 1]] as [string, string]
    })
}

// The project a path belongs to: the longest project path that contains it ('.' catches the rest).
export function projectOf(path: string, projects: Project[], repoPath = '.'): string {
  const own = projects.filter((p) => (repoPath === '.' ? !p.repo : p.path === repoPath))
  if (repoPath !== '.') return own[0]?.name ?? ''
  let best = ''
  let len = -1
  for (const p of own) {
    const pp = p.path.replace(/^\.\/?/, '').replace(/\/$/, '')
    if (pp === '' && len < 0) {
      best = p.name
      len = 0
    } else if (pp && (path === pp || path.startsWith(pp + '/')) && pp.length > len) {
      best = p.name
      len = pp.length
    }
  }
  return best
}

export type RepoInput = { name: string; path: string; base: string; defaultBranch: string; stacked?: boolean; nameStatus: string; untracked: string }

export function repoDiff(r: RepoInput, generated: string[], projects: Project[], tasks: Task[]): RepoDiff {
  const entries = new Map<string, string>()
  for (const [status, path] of parseNameStatus(r.nameStatus)) entries.set(path, status)
  for (const path of r.untracked.split('\n').map((l) => l.trim()).filter(Boolean)) if (!entries.has(path)) entries.set(path, '?')
  let excluded = 0
  const files: ChangedFile[] = []
  const prefix = r.path === '.' ? '' : r.path.replace(/\/$/, '') + '/'
  for (const [path, status] of [...entries].sort(([a], [b]) => a.localeCompare(b))) {
    if (matchesAny(path, generated)) {
      excluded++
      continue
    }
    const full = prefix + path
    const owners = tasks.filter((t) => fileList(t.files).some((g) => matchesAny(full, [g]) || matchesAny(path, [g]))).map((t) => t.id)
    files.push({ path, status, project: projectOf(path, projects, r.path), tasks: owners })
  }
  const exclude = generated.map((g) => ` ':(exclude,glob)${g}'`).join('')
  const dash = r.path === '.' ? '' : ` -C ${r.path}`
  return { name: r.name, path: r.path, base: r.base, defaultBranch: r.defaultBranch, stacked: r.stacked === true, files, excluded, diff: `git${dash} diff ${r.base.slice(0, 12)} -- .${exclude}` }
}

const STATUS: Record<string, string> = { A: 'added', M: 'modified', D: 'deleted', R: 'renamed', C: 'copied', T: 'type changed', '?': 'untracked' }

export function renderDiff(repos: RepoDiff[], skipped: { name: string; why: string }[], opts: { byProject?: boolean; byTask?: boolean } = {}): string {
  const out: string[] = ['# Feature diff']
  for (const r of repos) {
    out.push('', `## ${r.name} (\`${r.path}\`)`, `Base: \`${r.base.slice(0, 12)}\` (merge base with ${r.defaultBranch}${r.stacked ? ', the stack parent: the PR targets it' : ''}) · ${r.files.length} file(s)${r.excluded ? ` · ${r.excluded} left out (generated, review reports)` : ''}`, `Patch: \`${r.diff}\` (untracked files are new: read them whole)`)
    const line = (f: ChangedFile) => `- ${f.path} · ${STATUS[f.status] ?? f.status}${opts.byProject || !f.project ? '' : ` · ${f.project}`}${f.tasks.length ? ` · ${f.tasks.join(', ')}` : opts.byTask ? '' : ''}`
    if (opts.byProject) {
      const groups = new Map<string, ChangedFile[]>()
      for (const f of r.files) groups.set(f.project || '(no project)', [...(groups.get(f.project || '(no project)') ?? []), f])
      for (const [p, fs] of groups) out.push('', `### ${p}`, ...fs.map(line))
    } else if (opts.byTask) {
      const groups = new Map<string, ChangedFile[]>()
      for (const f of r.files) for (const t of f.tasks.length ? f.tasks : ['(no task)']) groups.set(t, [...(groups.get(t) ?? []), f])
      for (const [t, fs] of groups) out.push('', `### ${t}`, ...fs.map(line))
    } else out.push(...r.files.map(line))
  }
  for (const s of skipped) out.push('', `## ${s.name}: skipped`, s.why)
  return out.join('\n')
}
