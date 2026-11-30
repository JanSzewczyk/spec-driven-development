// `sdd spec ac-tick <ids> [--untick <ids>]`: the acceptance criteria checkboxes of spec.md.
import { tickCriteria } from '../../core/doc-edit.ts'
import type { Command } from '../command.ts'
import { featureFor, fail, isResult } from '../command.ts'

const ids = (v: string | true | undefined) => (typeof v === 'string' ? v.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean) : [])

export const command: Command = {
  group: 'spec',
  action: 'ac-tick',
  summary: 'tick the met acceptance criteria in spec.md (comma-separated ids) and untick the unmet ones',
  usage: '[<AC1,AC3>] [--untick <AC2>] [--feature <slug>]',
  readOnly: false,
  run(ctx, args, flags) {
    const tick = ids(args.join(','))
    const untick = ids(flags.untick)
    if (tick.length === 0 && untick.length === 0) return fail(1, 'usage: sdd spec ac-tick <AC1,AC3> [--untick <AC2>]')
    const feature = featureFor(ctx, flags)
    if (isResult(feature)) return feature
    if (feature.spec === null) return fail(2, `specs/${feature.slug}/spec.md is missing`)
    const r = tickCriteria(feature.spec, tick, untick)
    if (!r.ok) return fail(2, r.error)
    ctx.write(`specs/${feature.slug}/spec.md`, r.text)
    return { ok: true, data: { ticked: r.ticked, unticked: r.unticked } }
  },
}
