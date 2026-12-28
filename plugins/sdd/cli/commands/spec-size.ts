// `sdd spec size <S|M|L>`: the **Size:** line of spec.md, set by /sdd:clarify's triage.
import { setSpecSize } from '../../core/doc-edit.ts'
import type { Command } from '../command.ts'
import { featureFor, fail, isResult } from '../command.ts'

export const command: Command = {
  group: 'spec',
  action: 'size',
  summary: 'set **Size:** of spec.md (S | M | L): how many research agents /sdd:clarify runs and whether /sdd:plan and /sdd:tasks run the plan review',
  usage: '<S|M|L> [--feature <slug>]',
  readOnly: false,
  run(ctx, args, flags) {
    if (args.length !== 1) return fail(1, 'usage: sdd spec size <S|M|L>')
    const feature = featureFor(ctx, flags)
    if (isResult(feature)) return feature
    if (feature.spec === null) return fail(2, `specs/${feature.slug}/spec.md is missing`)
    const r = setSpecSize(feature.spec, args[0])
    if (!r.ok) return fail(args[0].toUpperCase() === 'XL' ? 2 : 1, r.error)
    ctx.write(`specs/${feature.slug}/spec.md`, r.text)
    return { ok: true, data: { from: r.from, to: args[0].toUpperCase() } }
  },
}
