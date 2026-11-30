// `sdd task brief <id> [--worktree]`: the brief /sdd:implement hands the implementer, every reference inlined.
import { isolationOf, loadCapabilities } from '../../core/capabilities.ts'
import { buildBrief } from '../../core/brief.ts'
import { parseEpicId, parseSpec } from '../../core/parse.ts'
import { featureFor, fail, isResult } from '../command.ts'
import type { Command } from '../command.ts'

export const command: Command = {
  group: 'task',
  action: 'brief',
  summary: 'the hand-over brief of a task: scope, files, AC texts, spec summary and edge cases, the plan sections it names, §2 checks, §5 rules, done means; --worktree adds the task-branch rules',
  usage: '<id> [--worktree] [--feature <slug>]',
  readOnly: true,
  run(ctx, args, flags) {
    if (args.length !== 1) return fail(1, 'usage: sdd task brief <id> [--worktree]')
    const feature = featureFor(ctx, flags)
    if (isResult(feature)) return feature
    if (!feature.spec || !feature.tasks) return fail(2, `specs/${feature.slug}/ needs spec.md and tasks.md`)
    const c = ctx.capabilities()
    const caps = loadCapabilities(c.yml, c.md)
    const iso = caps ? isolationOf(caps) : { mode: 'none' as const }
    const r = buildBrief({
      id: args[0],
      slug: feature.slug,
      epic: parseEpicId(feature.tasks) || '?',
      specBranch: parseSpec(feature.spec).branch,
      spec: feature.spec,
      plan: feature.plan,
      tasks: feature.tasks,
      constitution: ctx.read('specs/constitution.md'),
      caps,
      worktree: flags.worktree === true ? { merge: iso.mode === 'worktree' ? iso.merge : 'auto' } : null,
    })
    if (!r.ok) return fail(2, r.error)
    return { ok: true, data: { ...r.data, brief: r.text }, text: r.text }
  },
}
