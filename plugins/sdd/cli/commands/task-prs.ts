// `sdd task prs`: the pull requests of the feature's tasks and their state, asked once (never waits).
import { prList, taskPrs } from '../../core/merges.ts'
import { parseSpec, parseTasks } from '../../core/parse.ts'
import { taskIdOf } from '../../core/tasks-edit.ts'
import { featureFor, fail, git, isResult } from '../command.ts'
import type { Command } from '../command.ts'

export const command: Command = {
  group: 'task',
  action: 'prs',
  summary: "state of the tasks' pull requests into the SDD branch (OPEN / MERGED / CLOSED), asked once",
  usage: '[<id>…] [--feature <slug>]',
  readOnly: true,
  run(ctx, args, flags) {
    const feature = featureFor(ctx, flags)
    if (isResult(feature)) return feature
    if (!feature.spec || !feature.tasks) return fail(2, `specs/${feature.slug}/ needs spec.md and tasks.md`)
    const only = new Set(args.map(taskIdOf).filter(Boolean))
    const tasks = parseTasks(feature.tasks).filter((t) => only.size === 0 || only.has(t.id))
    const base = parseSpec(feature.spec).branch
    const r = git(ctx, ['gh', 'pr', 'list', '--base', base, '--state', 'all', '--limit', '200', '--json', 'number,state,url'])
    if (!r.ok) return fail(2, r.error)
    const prs = taskPrs(tasks, prList(r.out))
    const open = Object.values(prs).filter((p) => p.state === 'OPEN').map((p) => p.number)
    const lines = Object.entries(prs).map(([id, p]) => `- ${id}: #${p.number ?? '?'} ${p.state ?? 'unknown'}${p.url ? ` ${p.url}` : ''}`)
    return { ok: true, data: { prs, open }, text: ['# Task PRs into `' + base + '`', ...(lines.length ? lines : ['- no task has a `pr:`'])].join('\n') }
  },
}
