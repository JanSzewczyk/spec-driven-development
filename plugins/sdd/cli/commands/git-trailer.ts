// `sdd git trailer <Task|Epic> <id>`: HEAD carries `<Key>: <id>`; amended in when missing.
import { taskIdOf } from '../../core/tasks-edit.ts'
import { parseEpicId } from '../../core/parse.ts'
import { featureFor, fail, git, isResult } from '../command.ts'
import type { Command } from '../command.ts'

export const command: Command = {
  group: 'git',
  action: 'trailer',
  summary: 'make sure HEAD has the trailer `Task: <EPIC>-T<n>` or `Epic: <EPIC>`; amends HEAD when it is missing and not pushed yet',
  usage: '<Task|Epic> [<id>]',
  readOnly: false,
  run(ctx, args, flags) {
    const key = args[0] === 'task' || args[0] === 'Task' ? 'Task' : args[0] === 'epic' || args[0] === 'Epic' ? 'Epic' : null
    if (!key) return fail(1, 'usage: sdd git trailer <Task|Epic> [<id>]')
    let value = args[1] ?? ''
    if (key === 'Task' || !value) {
      const feature = featureFor(ctx, flags)
      if (isResult(feature)) return feature
      const epic = feature.tasks ? parseEpicId(feature.tasks) : ''
      if (!epic) return fail(2, `specs/${feature.slug}/tasks.md has no **Epic:** id`)
      if (key === 'Task') {
        const id = taskIdOf(value)
        if (!id) return fail(1, 'usage: sdd git trailer Task <T<n> | EPIC-T<n>>')
        value = `${epic}-${id}`
      } else value = epic
    }
    const have = git(ctx, ['git', 'log', '-1', `--format=%(trailers:key=${key},valueonly)`])
    if (!have.ok) return fail(2, have.error)
    const values = have.out.split('\n').map((v) => v.trim()).filter(Boolean)
    if (values.includes(value)) return { ok: true, data: { trailer: `${key}: ${value}`, amended: false } }
    if (values.length) return fail(2, `HEAD has ${key}: ${values.join(', ')}, not ${value}: check the commit`)
    const pushed = ctx.run(['git', 'branch', '-r', '--contains', 'HEAD'])
    if (pushed && pushed.exitCode === 0 && pushed.stdout.trim()) return fail(2, `HEAD is already pushed (${pushed.stdout.trim().split('\n')[0].trim()}): not amending; add the trailer in a new commit`)
    const amend = git(ctx, ['git', 'commit', '--amend', '--no-edit', '--trailer', `${key}: ${value}`])
    if (!amend.ok) return fail(2, amend.error)
    return { ok: true, data: { trailer: `${key}: ${value}`, amended: true } }
  },
}
