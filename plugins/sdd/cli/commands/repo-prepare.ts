// `sdd repo prepare <project>`: a sibling repository on the feature branch before its first edit.
import { loadCapabilities } from '../../core/capabilities.ts'
import { defaultBranchOf } from '../../core/diff.ts'
import { parseSpec } from '../../core/parse.ts'
import { featureFor, fail, git, isResult } from '../command.ts'
import type { Command } from '../command.ts'

export const command: Command = {
  group: 'repo',
  action: 'prepare',
  summary: "put a sibling repository (`repo: true` project) on the spec's branch: switch to it, or create it from its default branch; a dirty tree stops",
  usage: '<project> [--feature <slug>]',
  readOnly: false,
  run(ctx, args, flags) {
    if (args.length !== 1) return fail(1, 'usage: sdd repo prepare <project>')
    const c = ctx.capabilities()
    const project = loadCapabilities(c.yml, c.md)?.projects.find((p) => p.name === args[0])
    if (!project) return fail(2, `"${args[0]}" is not a project in specs/capabilities.yml`)
    if (!project.repo) return { ok: true, data: { project: project.name, path: project.path, note: 'not a sibling repository: nothing to prepare' } }
    const feature = featureFor(ctx, flags)
    if (isResult(feature)) return feature
    if (!feature.spec) return fail(2, `specs/${feature.slug}/spec.md is missing`)
    const branch = parseSpec(feature.spec).branch
    const cwd = project.path
    const now = git(ctx, ['git', 'branch', '--show-current'], cwd)
    if (!now.ok) return fail(2, `${project.path} is not a git checkout: ${now.error}`)
    if (now.out.trim() === branch) return { ok: true, data: { project: project.name, path: cwd, branch, action: 'already on it' } }
    const dirty = git(ctx, ['git', 'status', '--porcelain'], cwd)
    if (!dirty.ok) return fail(2, dirty.error)
    if (dirty.out.trim()) return fail(2, `${cwd} has uncommitted changes: ask the user before switching it to ${branch}`, { status: dirty.out.trim().split('\n') })
    if (ctx.run(['git', 'rev-parse', '--verify', '--quiet', 'refs/heads/' + branch], cwd)?.exitCode === 0) {
      const sw = git(ctx, ['git', 'switch', branch], cwd)
      if (!sw.ok) return fail(2, sw.error)
      return { ok: true, data: { project: project.name, path: cwd, branch, action: 'switched' } }
    }
    const symbolic = ctx.run(['git', 'symbolic-ref', '--short', '--quiet', 'refs/remotes/origin/HEAD'], cwd)
    const def = defaultBranchOf(symbolic?.exitCode === 0 ? symbolic.stdout : null, (b) => ctx.run(['git', 'rev-parse', '--verify', '--quiet', 'refs/heads/' + b], cwd)?.exitCode === 0)
    if (!def) return fail(2, `${cwd}: no default branch found to cut ${branch} from`)
    const co = git(ctx, ['git', 'checkout', '-b', branch, def], cwd)
    if (!co.ok) return fail(2, co.error)
    return { ok: true, data: { project: project.name, path: cwd, branch, action: `created from ${def}` } }
  },
}
