// `sdd epic suggest [<slug>]`: the Epic id for a feature, unique across specs/*/tasks.md.
import { suggestEpic } from '../../core/epic.ts'
import { parseEpicId } from '../../core/parse.ts'
import { featureFor, fail, isResult } from '../command.ts'
import type { Command } from '../command.ts'

export const command: Command = {
  group: 'epic',
  action: 'suggest',
  summary: "the Epic id of a feature from its slug, unique across specs/*/tasks.md; an existing **Epic:** is kept",
  usage: '[<slug>]',
  readOnly: true,
  run(ctx, args, flags) {
    let slug = args[0]
    if (!slug) {
      const feature = featureFor(ctx, flags)
      if (isResult(feature)) return feature
      const own = feature.tasks ? parseEpicId(feature.tasks) : ''
      if (own) return { ok: true, data: { epic: own, slug: feature.slug, existing: true } }
      slug = feature.slug
    }
    const taken = ctx.features().filter((f) => f.slug !== slug && f.tasks).map((f) => parseEpicId(f.tasks!)).filter(Boolean)
    const epic = suggestEpic(slug, taken)
    if (!epic) return fail(2, `no free epic id from "${slug}" (taken: ${taken.join(', ') || 'none'}): ask the user for one`)
    return { ok: true, data: { epic, slug, existing: false } }
  },
}
