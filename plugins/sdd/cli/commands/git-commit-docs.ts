// `sdd git commit-docs [--message <m>]`: commits specs/<slug>/ alone with the `Epic:` trailer.
import { parseEpicId, parseSpec } from '../../core/parse.ts'
import { featureFor, fail, git, isResult } from '../command.ts'
import type { Command } from '../command.ts'

export const command: Command = {
  group: 'git',
  action: 'commit-docs',
  summary: 'commit the uncommitted specs/<slug>/ (only that folder) with trailer Epic: <EPIC>; nothing to commit → no commit; refused off the feature branch',
  usage: '[--message "<subject>"] [--feature <slug>]',
  readOnly: false,
  run(ctx, _args, flags) {
    const feature = featureFor(ctx, flags)
    if (isResult(feature)) return feature
    if (!feature.spec) return fail(2, `specs/${feature.slug}/spec.md is missing`)
    const branch = parseSpec(feature.spec).branch
    if (ctx.branch() !== branch) return fail(2, `not on the feature branch ${branch} (now ${ctx.branch() || 'detached'}): not committing`)
    const epic = feature.tasks ? parseEpicId(feature.tasks) : ''
    if (!epic) return fail(2, `specs/${feature.slug}/tasks.md has no **Epic:** id: run \`/sdd:tasks\` first`)
    const dir = `specs/${feature.slug}/`
    const st = git(ctx, ['git', 'status', '--porcelain', '--', dir])
    if (!st.ok) return fail(2, st.error)
    if (!st.out.trim()) return { ok: true, data: { committed: false, reason: `${dir} has no changes` } }
    const add = git(ctx, ['git', 'add', '--', dir])
    if (!add.ok) return fail(2, add.error)
    const message = typeof flags.message === 'string' ? flags.message : `docs(${feature.slug}): add spec, plan and tasks`
    const c = git(ctx, ['git', 'commit', '-m', message, '--trailer', `Epic: ${epic}`, '--', dir])
    if (!c.ok) return fail(2, c.error)
    const sha = ctx.run(['git', 'rev-parse', '--short', 'HEAD'])?.stdout.trim() ?? ''
    return { ok: true, data: { committed: true, sha, message, trailer: `Epic: ${epic}` } }
  },
}
