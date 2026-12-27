// `sdd task changes <id>… [--base <sha>]`: what changed in the tree while tasks were handed over.
import { generatedPaths, loadCapabilities } from '../../core/capabilities.ts'
import { fileList } from '../../core/glob.ts'
import { parseTasks } from '../../core/parse.ts'
import { checkTaskChanges } from '../../core/task-check.ts'
import { taskIdOf } from '../../core/tasks-edit.ts'
import { featureFor, fail, git, isResult } from '../command.ts'
import type { Command, Ctx } from '../command.ts'

const lines = (out: string) => out.split('\n').map((l) => l.trim()).filter(Boolean)

// Changed and untracked files of one repository, and the commits since `base`.
function repoChanges(ctx: Ctx, path: string, base: string | null): { files: string[]; commits: string[] } | { error: string } {
  const cwd = path === '.' ? undefined : path
  const diff = git(ctx, ['git', 'diff', '--name-only', base ?? 'HEAD'], cwd)
  if (!diff.ok) return { error: diff.error }
  const untracked = git(ctx, ['git', 'ls-files', '--others', '--exclude-standard'], cwd)
  if (!untracked.ok) return { error: untracked.error }
  let commits: string[] = []
  if (base) {
    const log = git(ctx, ['git', 'log', '--format=%h %s', `${base}..HEAD`], cwd)
    if (!log.ok) return { error: log.error }
    commits = lines(log.out)
  }
  const at = (f: string) => (cwd ? `${cwd.replace(/\/$/, '')}/${f}` : f)
  return { files: [...new Set([...lines(diff.out), ...lines(untracked.out)])].map(at), commits }
}

export const command: Command = {
  group: 'task',
  action: 'changes',
  summary: "files changed and untracked since the hand-over: each task's own, the ones outside every task, commits made meanwhile, edits under specs/",
  usage: '<id>… [--base <sha>] [--feature <slug>]',
  readOnly: true,
  run(ctx, args, flags) {
    const ids = args.flatMap((a) => a.split(',')).map(taskIdOf)
    if (ids.length === 0 || ids.includes('')) return fail(1, 'usage: sdd task changes <id>… [--base <sha>]')
    const feature = featureFor(ctx, flags)
    if (isResult(feature)) return feature
    if (!feature.tasks) return fail(2, `specs/${feature.slug}/tasks.md is missing. Run \`/sdd:tasks\`.`)
    const all = parseTasks(feature.tasks)
    const missing = ids.filter((id) => !all.some((t) => t.id === id))
    if (missing.length) return fail(2, `${missing.join(', ')} is not in specs/${feature.slug}/tasks.md`)
    const tasks = ids.map((id) => all.find((t) => t.id === id)!)
    const c = ctx.capabilities()
    const caps = loadCapabilities(c.yml, c.md)
    // A task of a sibling repository is checked there; `--base` names a commit of the spec repo only.
    const paths = [...new Set(tasks.map((t) => caps?.projects.find((p) => p.name === t.project && p.repo)?.path ?? '.'))]
    if (!paths.includes('.')) paths.unshift('.')
    const base = typeof flags.base === 'string' ? flags.base : null
    const files: string[] = []
    const commits: string[] = []
    for (const path of paths) {
      const r = repoChanges(ctx, path, path === '.' ? base : null)
      if ('error' in r) return fail(2, r.error)
      files.push(...r.files)
      commits.push(...r.commits)
    }
    const r = checkTaskChanges({ slug: feature.slug, files, tasks: tasks.map((t) => ({ id: t.id, files: fileList(t.files) })), commits, generated: caps ? generatedPaths(caps) : [] })
    const list = (files: string[]) => (files.length ? files.map((f) => `- ${f}`) : ['- none'])
    const text = [
      `# Changes: ${r.ok ? 'OK' : 'NOT OK'}`,
      ...r.problems.map((p) => `- ${p}`),
      ...r.tasks.flatMap((t) => ['', `## ${t.id}`, ...list(t.files)]),
      '',
      '## Outside every task',
      ...list(r.outside),
    ].join('\n')
    return { ok: true, data: { ...r }, text }
  },
}
