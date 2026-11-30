// `sdd config migrate`: capabilities to the current format. The format-2 capabilities.md becomes
// capabilities.yml (the .md is left for the skill to delete after showing the result); a format-3 file
// gets misplaced keys moved, missing top-level keys added, `format` raised and the $schema pin moved.
import { CAPABILITIES_PATH } from '../../core/formats.ts'
import { migrateLegacy, repairCapabilities } from '../../core/init.ts'
import type { Command } from '../command.ts'
import { fail, pluginVersion } from '../command.ts'

export const command: Command = {
  group: 'config',
  action: 'migrate',
  summary: 'bring capabilities to the current format: capabilities.md → capabilities.yml, misplaced keys moved, missing keys added, format and $schema pin raised',
  usage: '',
  readOnly: false,
  run(ctx) {
    const version = pluginVersion(ctx)
    const tpl = ctx.readAbs(ctx.pluginRoot + '/skills/doctor/templates/capabilities.yml.template')
    if (!version || tpl === null) return fail(2, 'the sdd plugin looks broken: plugin.json or the capabilities template is unreadable')
    const template = tpl.replace(/\{\{sdd_version\}\}/g, version)
    const { yml, md } = ctx.capabilities()
    if (yml === null && md === null) return fail(2, 'no specs/capabilities.yml or .md: run `/sdd:doctor init` to create it from the template')
    const r = yml === null ? migrateLegacy(md!, template) : repairCapabilities(yml, template, version)
    if (r.errors.length) return fail(2, r.errors.join('; '))
    ctx.write(CAPABILITIES_PATH, r.text.endsWith('\n') ? r.text : r.text + '\n')
    return { ok: true, data: { from: yml === null ? 'specs/capabilities.md' : CAPABILITIES_PATH, moved: r.moved, dropped: r.dropped, notes: r.notes, ...(yml === null ? { delete: ['specs/capabilities.md', ...(ctx.exists('.claude/capabilities.md') ? ['.claude/capabilities.md'] : [])] } : {}) } }
  },
}
