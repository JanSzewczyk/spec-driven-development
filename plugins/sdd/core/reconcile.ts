// Reconcile isolated tasks (references/status-lifecycle.md): which tasks with `branch:` / `pr:` were
// merged into the SDD branch and need `review` written, which PRs were closed, which still wait. Pure:
// the host collects the PR states and, per branch-only task, whether it landed.
import { mergeState } from './merges.ts'
import type { PrState } from './merges.ts'
import type { Task } from './parse.ts'

export type ReconcileItem = { id: string; branch: string; pr: string; state: 'merged' | 'closed' | 'open' | 'running' }
export type ReconcilePlan = { merged: ReconcileItem[]; closed: ReconcileItem[]; open: ReconcileItem[]; running: ReconcileItem[] }

// `landed`: per task id, for a task with only `branch:`: ancestor of the SDD branch and its tip has the Task: trailer.
export function reconcilePlan(tasks: Task[], states: Map<number, PrState> | null, landed: Record<string, boolean>): ReconcilePlan {
  const out: ReconcilePlan = { merged: [], closed: [], open: [], running: [] }
  for (const t of tasks) {
    if (!t.branch && !t.pr) continue
    if (t.status === 'review' || t.status === 'done') continue
    const s = mergeState(t, states, t.pr ? null : (landed[t.id] ?? false))
    const item: ReconcileItem = { id: t.id, branch: t.branch, pr: t.pr, state: s ?? 'running' }
    ;(s === 'merged' ? out.merged : s === 'closed' ? out.closed : s === 'open' ? out.open : out.running).push(item)
  }
  return out
}

export function renderReconcile(p: ReconcilePlan, applied: { moved: string[]; cleaned: string[]; pulled: boolean; errors: string[] } | null): string {
  const line = (label: string, xs: ReconcileItem[], what: (x: ReconcileItem) => string) => (xs.length ? [`- ${label}: ${xs.map(what).join(', ')}`] : [])
  const out = ['# Reconcile']
  out.push(
    ...line(applied ? 'merged, set to review' : 'merged, status not written yet', p.merged, (x) => x.id),
    ...line('PR closed without merging (stays in-progress)', p.closed, (x) => `${x.id} (${x.pr})`),
    ...line('PR open, waiting for the merge', p.open, (x) => `${x.id} (${x.pr})`),
    ...line('still running or not merged', p.running, (x) => `${x.id} (${x.branch || x.pr})`),
  )
  if (out.length === 1) out.push('- nothing to reconcile')
  if (!applied && p.merged.length) out.push('', 'Run `sdd task reconcile --apply` to write review and clean up.')
  if (applied) {
    if (applied.pulled) out.push('- pulled the SDD branch (--ff-only)')
    if (applied.cleaned.length) out.push(`- removed: ${applied.cleaned.join(', ')}`)
    for (const e of applied.errors) out.push(`- ⚠️ ${e}`)
  }
  return out.join('\n')
}
