// `sdd task status <id>[,<id>…] <status> [--branch <name>] [--pr <url>] [--reopen]`: moves tasks in
// tasks.md; the first `in-progress` also moves spec.md and plan.md, the last `done` closes them;
// `review` drops `branch:` and `pr:`; --reopen for the two documented moves back.
import { applyTaskStatus } from '../../core/tasks-edit.ts'
import type { Command } from '../command.ts'
import { featureFor, fail, isResult } from '../command.ts'

export const command: Command = {
  group: 'task',
  action: 'status',
  summary: "set tasks' status (forward; --reopen: back to in-progress or draft); first in-progress moves spec and plan, the last done closes them; review clears branch/pr",
  usage: '<id>[,<id>…] <draft|in-progress|review|done> [--branch <name>] [--pr <url>] [--reopen]',
  readOnly: false,
  run(ctx, args, flags) {
    if (args.length !== 2) return fail(1, 'usage: sdd task status <id>[,<id>…] <status> [--branch <name>] [--pr <url>] [--reopen]')
    const feature = featureFor(ctx, flags)
    if (isResult(feature)) return feature
    if (feature.tasks === null) return fail(2, `specs/${feature.slug}/tasks.md is missing. Run \`/sdd:tasks\`.`)
    const text = (v: string | true | undefined) => (typeof v === 'string' ? v : undefined)
    const ids = args[0].split(',').map((s) => s.trim()).filter(Boolean)
    let docs = { tasks: feature.tasks, spec: feature.spec, plan: feature.plan }
    const moved: { task: string; from: string; to: string }[] = []
    for (const id of ids) {
      const r = applyTaskStatus(docs, id, args[1], { branch: text(flags.branch), pr: text(flags.pr), reopen: flags.reopen === true })
      if (!r.ok) return fail(2, r.error, moved.length ? { notWritten: moved } : undefined)
      docs = { tasks: r.tasks, spec: r.spec, plan: r.plan }
      moved.push({ task: id, from: r.from, to: r.to })
    }
    const dir = `specs/${feature.slug}/`
    ctx.write(dir + 'tasks.md', docs.tasks)
    if (docs.spec !== null) ctx.write(dir + 'spec.md', docs.spec)
    if (docs.plan !== null) ctx.write(dir + 'plan.md', docs.plan)
    return { ok: true, data: moved.length === 1 ? moved[0] : { tasks: moved } }
  },
}
