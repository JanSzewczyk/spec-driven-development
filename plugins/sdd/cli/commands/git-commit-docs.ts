// `sdd git commit-docs [--message <m>]`: commits specs/<slug>/ alone with the `Epic:` trailer.
import { evidenceRoot } from '../../core/evidence.ts'
import { parseEpicId, parseReview, parseSpec } from '../../core/parse.ts'
import { featureFor, fail, git, isResult } from '../command.ts'
import type { Command } from '../command.ts'

export const command: Command = {
  group: 'git',
  action: 'commit-docs',
  summary: 'commit the uncommitted specs/<slug>/ (only that folder, without a review.md that is not READY and its review/ reports) with trailer Epic: <EPIC>; nothing to commit → no commit; refused off the feature branch',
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
    // A review.md that is not READY is never committed (/sdd:review's rule), nor are the runs' reports before READY.
    const ready = feature.review !== null && parseReview(feature.review) === 'READY'
    const paths = [dir]
    if (feature.review !== null && !ready) paths.push(`:(exclude)${dir}review.md`)
    if (!ready && ctx.exists(evidenceRoot(feature.slug))) paths.push(`:(exclude)${evidenceRoot(feature.slug)}`)
    const st = git(ctx, ['git', 'status', '--porcelain', '--', ...paths])
    if (!st.ok) return fail(2, st.error)
    if (!st.out.trim()) return { ok: true, data: { committed: false, reason: `${dir} has no changes` } }
    const add = git(ctx, ['git', 'add', '--', ...paths])
    if (!add.ok) return fail(2, add.error)
    // Added only while the documents are new to git; a re-run that changes statuses updates them.
    const isNew = st.out.split('\n').some((l) => /^(\?\?|A.) /.test(l) && (l.slice(3) === dir || /^(spec|plan|tasks)\.md$/.test(l.slice(3 + dir.length))))
    const message = typeof flags.message === 'string' ? flags.message : `docs(${feature.slug}): ${isNew ? 'add' : 'update'} spec, plan and tasks`
    const c = git(ctx, ['git', 'commit', '-m', message, '--trailer', `Epic: ${epic}`, '--', ...paths])
    if (!c.ok) return fail(2, c.error)
    const sha = ctx.run(['git', 'rev-parse', '--short', 'HEAD'])?.stdout.trim() ?? ''
    return { ok: true, data: { committed: true, sha, message, trailer: `Epic: ${epic}` } }
  },
}
