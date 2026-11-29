// `sdd task land <id>`: merge: auto for a task that reported back: rebase its branch on the SDD branch,
// fast-forward the SDD branch, set `review`, remove the worktree and the branch. A conflict aborts the
// rebase and leaves the task in-progress with its branch.
import { worktreeOf } from '../../core/merges.ts'
import { parseSpec, parseTasks } from '../../core/parse.ts'
import { applyTaskStatus, taskIdOf } from '../../core/tasks-edit.ts'
import { featureFor, fail, git, isResult } from '../command.ts'
import type { Command } from '../command.ts'

export const command: Command = {
  group: 'task',
  action: 'land',
  summary: 'merge: auto — rebase the task branch on the SDD branch, fast-forward, set review, remove its worktree and branch; a conflict leaves it in-progress',
  usage: '<id> [--feature <slug>]',
  readOnly: false,
  run(ctx, args, flags) {
    const id = taskIdOf(args[0] ?? '')
    if (!id || args.length !== 1) return fail(1, 'usage: sdd task land <id>')
    const feature = featureFor(ctx, flags)
    if (isResult(feature)) return feature
    if (!feature.spec || !feature.tasks) return fail(2, `specs/${feature.slug}/ needs spec.md and tasks.md`)
    const spec = parseSpec(feature.spec).branch
    if (ctx.branch() !== spec) return fail(2, `land runs on the SDD branch ${spec} (now ${ctx.branch() || 'detached'})`)
    const task = parseTasks(feature.tasks).find((t) => t.id === id)
    if (!task) return fail(2, `task ${id} is not in specs/${feature.slug}/tasks.md`)
    if (!task.branch) return fail(2, `${id} has no branch: in tasks.md`)
    const porcelain = ctx.run(['git', 'worktree', 'list', '--porcelain'])?.stdout ?? ''
    const wt = worktreeOf(porcelain, task.branch)
    const rebase = wt ? ctx.run(['git', 'rebase', spec], wt) : ctx.run(['git', 'rebase', spec, task.branch])
    if (!rebase || rebase.exitCode !== 0) {
      ctx.run(['git', 'rebase', '--abort'], wt ?? undefined)
      if (!wt) ctx.run(['git', 'switch', spec])
      const why = (rebase?.stderr || rebase?.stdout || 'git could not start').trim().split('\n').slice(0, 3).join(' ')
      return fail(2, `${id}: rebase of ${task.branch} on ${spec} failed (${why}); aborted. The task stays in-progress with its branch.`)
    }
    if (!wt) {
      const back = git(ctx, ['git', 'switch', spec])
      if (!back.ok) return fail(2, back.error)
    }
    const ff = git(ctx, ['git', 'merge', '--ff-only', task.branch])
    if (!ff.ok) return fail(2, ff.error)
    const r = applyTaskStatus({ tasks: feature.tasks, spec: feature.spec, plan: feature.plan }, id, 'review')
    if (!r.ok) return fail(2, r.error)
    const dir = `specs/${feature.slug}/`
    ctx.write(dir + 'tasks.md', r.tasks)
    if (r.spec !== null) ctx.write(dir + 'spec.md', r.spec)
    if (r.plan !== null) ctx.write(dir + 'plan.md', r.plan)
    const errors: string[] = []
    if (wt) {
      const w = git(ctx, ['git', 'worktree', 'remove', wt])
      if (!w.ok) errors.push(w.error)
    }
    const b = git(ctx, ['git', 'branch', '-d', task.branch])
    if (!b.ok) errors.push(b.error)
    return { ok: true, data: { task: id, branch: task.branch, worktree: wt, status: 'review', errors } }
  },
}
