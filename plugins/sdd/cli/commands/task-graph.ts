// `sdd task graph`: rewrites `## Flow` (Mermaid) and the `Order:` line of tasks.md from depends_on.
import { taskGraph } from '../../core/doc-edit.ts'
import type { Command } from '../command.ts'
import { featureFor, fail, isResult } from '../command.ts'

export const command: Command = {
  group: 'task',
  action: 'graph',
  summary: 'rewrite the ## Flow Mermaid graph and the Order: line of tasks.md from depends_on',
  usage: '[--feature <slug>]',
  readOnly: false,
  run(ctx, _args, flags) {
    const feature = featureFor(ctx, flags)
    if (isResult(feature)) return feature
    if (feature.tasks === null) return fail(2, `specs/${feature.slug}/tasks.md is missing`)
    const r = taskGraph(feature.tasks)
    if (!r.ok) return fail(2, r.error)
    ctx.write(`specs/${feature.slug}/tasks.md`, r.text)
    return { ok: true, data: { order: r.order } }
  },
}
