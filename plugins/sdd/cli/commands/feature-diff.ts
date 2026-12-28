// `sdd feature diff`: the feature's changed files per repository since the merge base with the default branch.
import { generatedPaths, loadCapabilities } from '../../core/capabilities.ts'
import { evidenceRoot } from '../../core/evidence.ts'
import { renderDiff, repoDiff } from '../../core/diff.ts'
import type { RepoDiff } from '../../core/diff.ts'
import { parseSpec, parseTasks } from '../../core/parse.ts'
import { defaultBranch, featureFor, fail, git, isResult, stackParent } from '../command.ts'
import type { Command, Ctx } from '../command.ts'

function repoInput(ctx: Ctx, name: string, path: string, base?: string) {
  const cwd = path === '.' ? undefined : path
  const def = defaultBranch(ctx, cwd)
  const branch = cwd ? (ctx.run(['git', 'branch', '--show-current'], cwd)?.stdout.trim() ?? '') : ctx.branch()
  const parent = base ? null : stackParent(ctx, branch, def, cwd)
  const against = base ?? parent?.name ?? def
  if (!against) return { error: 'no default branch found (origin/HEAD, main or master); pass --base <ref>' }
  const remote = ctx.run(['git', 'rev-parse', '--verify', '--quiet', 'origin/' + against], cwd)?.exitCode === 0
  const mb = git(ctx, ['git', 'merge-base', 'HEAD', parent ? parent.ref : remote && !base ? 'origin/' + against : against], cwd)
  if (!mb.ok) return { error: mb.error }
  const ns = git(ctx, ['git', 'diff', '--name-status', '-M', mb.out.trim()], cwd)
  const un = git(ctx, ['git', 'ls-files', '--others', '--exclude-standard'], cwd)
  if (!ns.ok) return { error: ns.error }
  return { name, path, base: mb.out.trim(), defaultBranch: against, stacked: parent !== null, nameStatus: ns.out, untracked: un.ok ? un.out : '' }
}

export const command: Command = {
  group: 'feature',
  action: 'diff',
  summary: 'the feature diff: changed, uncommitted and untracked files per repository since the merge base with the default branch (or the stack-parent of the branch), generated globs left out, with project and task per file',
  usage: '[--by-project | --by-task] [--base <ref>] [--feature <slug>]',
  readOnly: true,
  run(ctx, _args, flags) {
    const feature = featureFor(ctx, flags)
    if (isResult(feature)) return feature
    const c = ctx.capabilities()
    const caps = loadCapabilities(c.yml, c.md)
    const generated = caps ? generatedPaths(caps) : []
    const projects = caps?.projects ?? []
    const tasks = feature.tasks ? parseTasks(feature.tasks) : []
    const branch = feature.spec ? parseSpec(feature.spec).branch : ctx.branch()
    const base = typeof flags.base === 'string' ? flags.base : undefined
    const repos: RepoDiff[] = []
    const skipped: { name: string; why: string }[] = []
    const own = repoInput(ctx, 'spec repo', '.', base)
    if ('error' in own) return fail(2, own.error)
    // The reports of earlier review runs are not the feature's work.
    const evidence = evidenceRoot(feature.slug)
    repos.push(repoDiff(own, ctx.exists(evidence) ? [...generated, `${evidence}/**`] : generated, projects, tasks))
    for (const p of projects.filter((x) => x.repo)) {
      const on = ctx.run(['git', 'branch', '--show-current'], p.path)
      if (!on || on.exitCode !== 0) skipped.push({ name: p.name, why: `\`${p.path}\` is not a git checkout` })
      else if (on.stdout.trim() !== branch) skipped.push({ name: p.name, why: `\`${p.path}\` is on \`${on.stdout.trim()}\`, not \`${branch}\`: not touched by this feature` })
      else {
        const r = repoInput(ctx, p.name, p.path)
        if ('error' in r) skipped.push({ name: p.name, why: r.error })
        else repos.push(repoDiff(r, generated, projects, tasks))
      }
    }
    return { ok: true, data: { repos, skipped, generated }, text: renderDiff(repos, skipped, { byProject: flags['by-project'] === true, byTask: flags['by-task'] === true }) }
  },
}
