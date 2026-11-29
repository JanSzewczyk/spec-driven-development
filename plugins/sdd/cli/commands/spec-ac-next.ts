// `sdd spec ac-next`: the next acceptance criterion id, never one spec.md has used before.
import { featurePath } from '../../core/features.ts'
import { nextAcId } from '../../core/review.ts'
import { featureFor, fail, isResult } from '../command.ts'
import type { Command } from '../command.ts'

export const command: Command = {
  group: 'spec',
  action: 'ac-next',
  summary: "the next acceptance criterion id: above every id in spec.md and in its git history, so a dropped id is never reused",
  usage: '[--feature <slug>]',
  readOnly: true,
  run(ctx, _args, flags) {
    const feature = featureFor(ctx, flags)
    if (isResult(feature)) return feature
    if (!feature.spec) return fail(2, `specs/${feature.slug}/spec.md is missing`)
    const log = ctx.run(['git', 'log', '-p', '--format=', '--', featurePath(feature.slug, 'spec')])
    return { ok: true, data: { id: nextAcId(feature.spec, log && log.exitCode === 0 ? log.stdout : ''), history: !!log && log.exitCode === 0 } }
  },
}
