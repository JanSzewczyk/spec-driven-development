// `sdd doc status <spec|plan> <status>`: the **Status:** line of spec.md or plan.md, only forward.
import { applyDocStatus } from '../../core/tasks-edit.ts'
import type { Command } from '../command.ts'
import { featureFor, fail, isResult } from '../command.ts'

export const command: Command = {
  group: 'doc',
  action: 'status',
  summary: 'set **Status:** of spec.md or plan.md, only forward; already later → unchanged, not an error',
  usage: '<spec|plan> <status> [--feature <slug>]',
  readOnly: false,
  run(ctx, args, flags) {
    const kind = args[0]
    if (args.length !== 2 || (kind !== 'spec' && kind !== 'plan')) return fail(1, 'usage: sdd doc status <spec|plan> <status>')
    const feature = featureFor(ctx, flags)
    if (isResult(feature)) return feature
    const text = feature[kind]
    if (text === null) return fail(2, `specs/${feature.slug}/${kind}.md is missing`)
    const r = applyDocStatus(text, kind, args[1])
    if (!r.ok) {
      // "unless already later": a later status is kept and reported, the step goes on.
      if (/moves only forward/.test(r.error)) return { ok: true, data: { doc: kind, status: r.error.match(/is (\S+);/)?.[1] ?? '', unchanged: true } }
      return fail(2, r.error)
    }
    ctx.write(`specs/${feature.slug}/${kind}.md`, r.text)
    return { ok: true, data: { doc: kind, from: r.from, to: args[1] } }
  },
}
