// `sdd review accept <n,…>|--all --reason "<why>"`: moves acceptable blockers to ## Accepted.
import { acceptBlockers } from '../../core/doc-edit.ts'
import type { Command } from '../command.ts'
import { featureFor, fail, isResult } from '../command.ts'

export const command: Command = {
  group: 'review',
  action: 'accept',
  summary: "move acceptable blockers (numbers from `sdd review show`, or --all) to ## Accepted with the user's reason; none left → verdict READY; must-fix ones are refused",
  usage: '<n,…> | --all --reason "<why>" [--feature <slug>]',
  readOnly: false,
  run(ctx, args, flags) {
    const which = flags.all === true ? 'all' : args.join(',').split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0)
    if (which !== 'all' && which.length === 0) return fail(1, 'usage: sdd review accept <n,…> | --all --reason "<why>"')
    const feature = featureFor(ctx, flags)
    if (isResult(feature)) return feature
    if (feature.review === null) return fail(2, `specs/${feature.slug}/review.md is missing`)
    const r = acceptBlockers(feature.review, which, typeof flags.reason === 'string' ? flags.reason : '')
    if (!r.ok) return fail(2, r.error)
    ctx.write(`specs/${feature.slug}/review.md`, r.text)
    return { ok: true, data: { accepted: r.accepted, verdict: r.ready ? 'READY' : 'NOT READY' } }
  },
}
