// `sdd init template`: brings an older specs/template.md up to this version without replacing it.
import { updateTemplate } from '../../core/init.ts'
import type { Command } from '../command.ts'
import { fail } from '../command.ts'

export const command: Command = {
  group: 'init',
  action: 'template',
  summary: 'add to specs/template.md what this version needs (**Size:**, missing sections, "verified by"), drop a never-filled "Testing guidelines"; the rest stays as written',
  usage: '',
  readOnly: false,
  run(ctx) {
    const plugin = ctx.readAbs(ctx.pluginRoot + '/skills/doctor/templates/specs/template.md')
    if (plugin === null) return fail(2, 'the sdd plugin looks broken: the spec template is unreadable')
    const project = ctx.read('specs/template.md')
    if (project === null) return fail(2, 'specs/template.md is missing: copy the plugin template (`/sdd:doctor init`)')
    const r = updateTemplate(project, plugin)
    if (r.text !== project) ctx.write('specs/template.md', r.text)
    return { ok: true, data: { added: r.added, removed: r.removed } }
  },
}
