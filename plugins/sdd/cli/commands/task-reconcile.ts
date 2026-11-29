// `sdd task reconcile [--apply]`: which isolated tasks were merged into the SDD branch; --apply writes
// `review`, pulls the SDD branch for merged PRs and removes each merged task's worktree and branch.
import { hasTaskTrailer, prStates, worktreeOf } from '../../core/merges.ts'
import type { PrState } from '../../core/merges.ts'
import { parseEpicId, parseSpec, parseTasks } from '../../core/parse.ts'
import { reconcilePlan, renderReconcile } from '../../core/reconcile.ts'
import { applyTaskStatus } from '../../core/tasks-edit.ts'
import { featureFor, fail, git, isResult } from '../command.ts'
import type { Command } from '../command.ts'

export const command: Command = {
  group: 'task',
  action: 'reconcile',
  summary: 'tasks with branch: or pr: → merged / closed / open / running, checked once; --apply sets merged ones to review, pulls the SDD branch and removes their worktree and branch',
  usage: '[--apply] [--feature <slug>]',
  readOnly: false,
  run(ctx, _args, flags) {
    const feature = featureFor(ctx, flags)
    if (isResult(feature)) return feature
    if (!feature.spec || !feature.tasks) return fail(2, `specs/${feature.slug}/ needs spec.md and tasks.md`)
    const spec = parseSpec(feature.spec).branch
    const epic = parseEpicId(feature.tasks)
    const tasks = parseTasks(feature.tasks)
    const isolated = tasks.filter((t) => (t.branch || t.pr) && t.status !== 'review' && t.status !== 'done')
    let states: Map<number, PrState> | null = null
    if (isolated.some((t) => t.pr)) {
      const r = git(ctx, ['gh', 'pr', 'list', '--base', spec, '--state', 'all', '--limit', '200', '--json', 'number,state'])
      if (!r.ok) return fail(2, `cannot read the task PRs: ${r.error}`)
      states = prStates(r.out)
    }
    const landed: Record<string, boolean> = {}
    for (const t of isolated.filter((x) => x.branch && !x.pr)) {
      const anc = ctx.run(['git', 'merge-base', '--is-ancestor', t.branch, spec])
      const msg = ctx.run(['git', 'log', '-1', '--format=%B', t.branch])
      landed[t.id] = anc?.exitCode === 0 && msg?.exitCode === 0 && hasTaskTrailer(msg.stdout, `${epic}-${t.id}`)
    }
    const plan = reconcilePlan(tasks, states, landed)
    if (flags.apply !== true || plan.merged.length === 0) return { ok: true, data: { ...plan, applied: false }, text: renderReconcile(plan, null) }

    if (ctx.branch() !== spec) return fail(2, `--apply runs on the SDD branch ${spec} (now ${ctx.branch() || 'detached'})`)
    const errors: string[] = []
    let pulled = false
    if (plan.merged.some((m) => m.pr)) {
      const p = git(ctx, ['git', 'pull', '--ff-only'])
      if (p.ok) pulled = true
      else errors.push(`git pull --ff-only failed: ${p.error}`)
    }
    let docs = { tasks: feature.tasks, spec: feature.spec, plan: feature.plan }
    const moved: string[] = []
    for (const m of plan.merged) {
      const r = applyTaskStatus(docs, m.id, 'review')
      if (!r.ok) {
        errors.push(r.error)
        continue
      }
      docs = { tasks: r.tasks, spec: r.spec, plan: r.plan }
      moved.push(m.id)
    }
    const dir = `specs/${feature.slug}/`
    ctx.write(dir + 'tasks.md', docs.tasks)
    if (docs.spec !== null) ctx.write(dir + 'spec.md', docs.spec)
    if (docs.plan !== null) ctx.write(dir + 'plan.md', docs.plan)
    const cleaned: string[] = []
    const porcelain = ctx.run(['git', 'worktree', 'list', '--porcelain'])?.stdout ?? ''
    for (const m of plan.merged.filter((x) => moved.includes(x.id) && x.branch)) {
      const wt = worktreeOf(porcelain, m.branch)
      if (wt) {
        const w = git(ctx, ['git', 'worktree', 'remove', wt])
        if (w.ok) cleaned.push(wt)
        else errors.push(w.error)
      }
      // A squash-merged PR leaves the branch "unmerged" for git; GitHub's MERGED is the proof then.
      const b = git(ctx, ['git', 'branch', m.pr ? '-D' : '-d', m.branch])
      if (b.ok) cleaned.push(m.branch)
      else errors.push(b.error)
    }
    return { ok: true, data: { ...plan, applied: true, moved, cleaned, pulled, errors }, text: renderReconcile(plan, { moved, cleaned, pulled, errors }) }
  },
}
