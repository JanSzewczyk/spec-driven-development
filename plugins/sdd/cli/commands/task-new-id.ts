// `sdd task new-id`: the next unused task id of the feature.
import { parseTasks } from '../../core/parse.ts'
import { featureFor, isResult } from '../command.ts'
import type { Command } from '../command.ts'

export const command: Command = {
  group: 'task',
  action: 'new-id',
  summary: 'the next unused task id (T<n>) in tasks.md',
  usage: '[--feature <slug>]',
  readOnly: true,
  run(ctx, _args, flags) {
    const feature = featureFor(ctx, flags)
    if (isResult(feature)) return feature
    const nums = (feature.tasks ? parseTasks(feature.tasks) : []).map((t) => Number(t.id.slice(1)))
    return { ok: true, data: { id: `T${(nums.length ? Math.max(...nums) : 0) + 1}` } }
  },
}
