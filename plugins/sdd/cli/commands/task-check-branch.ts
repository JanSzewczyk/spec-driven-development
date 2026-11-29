// `sdd task check-branch <id>`: check a task branch that reported back, before it is merged.
import { fileList } from '../../core/glob.ts'
import { taskBranch } from '../../core/formats.ts'
import { parseEpicId, parseSpec, parseTasks } from '../../core/parse.ts'
import { checkTaskBranch } from '../../core/task-check.ts'
import { taskIdOf } from '../../core/tasks-edit.ts'
import { featureFor, fail, git, isResult } from '../command.ts'
import type { Command } from '../command.ts'

export const command: Command = {
  group: 'task',
  action: 'check-branch',
  summary: "a task branch that reported back: contains the SDD branch, Task: trailer on every commit, diff inside the task's files, nothing under specs/",
  usage: '<id> [--branch <name>] [--feature <slug>]',
  readOnly: true,
  run(ctx, args, flags) {
    const id = taskIdOf(args[0] ?? '')
    if (!id || args.length !== 1) return fail(1, 'usage: sdd task check-branch <id> [--branch <name>]')
    const feature = featureFor(ctx, flags)
    if (isResult(feature)) return feature
    if (!feature.spec || !feature.tasks) return fail(2, `specs/${feature.slug}/ needs spec.md and tasks.md`)
    const task = parseTasks(feature.tasks).find((t) => t.id === id)
    if (!task) return fail(2, `task ${id} is not in specs/${feature.slug}/tasks.md`)
    const epic = parseEpicId(feature.tasks)
    const spec = parseSpec(feature.spec).branch
    const branch = typeof flags.branch === 'string' ? flags.branch : task.branch || taskBranch(spec, epic, id)
    const anc = ctx.run(['git', 'merge-base', '--is-ancestor', spec, branch])
    if (anc === null) return fail(2, 'git could not start')
    const log = git(ctx, ['git', 'log', '--format=%B%x1e', `${spec}..${branch}`])
    if (!log.ok) return fail(2, log.error)
    const diff = git(ctx, ['git', 'diff', '--name-only', `${spec}...${branch}`])
    if (!diff.ok) return fail(2, diff.error)
    const r = checkTaskBranch({
      fullId: `${epic}-${id}`,
      specBranch: spec,
      branch,
      containsSpec: anc.exitCode === 0,
      messages: log.out.split('\x1e').map((m) => m.trim()).filter(Boolean),
      files: diff.out.split('\n').map((l) => l.trim()).filter(Boolean),
      taskFiles: fileList(task.files),
    })
    const text = [`# ${epic}-${id} on \`${branch}\`: ${r.ok ? 'OK' : 'NOT OK'}`, `${r.commits} commit(s), ${r.files.length} file(s)`, ...r.problems.map((p) => `- ${p}`)].join('\n')
    return { ok: true, data: { branch, ...r }, text }
  },
}
