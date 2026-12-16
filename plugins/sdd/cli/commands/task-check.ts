// `sdd task check`: what /sdd:tasks must fix before it commits tasks.md.
import { checkTasks } from '../../core/task-check.ts'
import { featureFor, fail, isResult } from '../command.ts'
import type { Command } from '../command.ts'

export const command: Command = {
  group: 'task',
  action: 'check',
  summary: 'tasks.md against spec.md and plan.md: AC with no task, task with no AC, unknown AC, missing dependency, cycle, independent tasks with overlapping files, `uses` without a matching `provides`, planned file with no task, no Contracts across projects, missing path not marked (new)',
  usage: '[--feature <slug>]',
  readOnly: true,
  run(ctx, _args, flags) {
    const feature = featureFor(ctx, flags)
    if (isResult(feature)) return feature
    if (!feature.spec || !feature.tasks) return fail(2, `specs/${feature.slug}/ needs spec.md and tasks.md`)
    const problems = checkTasks(feature.spec, feature.tasks, { plan: feature.plan, exists: (p) => ctx.exists(p) })
    const text = problems.length ? ['# tasks.md: fix before committing', ...problems.map((p) => `- ${p.kind}: ${p.text}`)].join('\n') : '# tasks.md: no problems'
    return { ok: true, data: { ok: problems.length === 0, problems }, text }
  },
}
