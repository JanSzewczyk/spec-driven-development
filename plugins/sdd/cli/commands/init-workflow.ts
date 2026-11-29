// `sdd init workflow [--pr-only]`: .github/workflows/sdd-check.yml from the template, pinned to this version.
import { WORKFLOW_PATH } from '../../core/formats.ts'
import { workflowFrom } from '../../core/init.ts'
import type { Command } from '../command.ts'
import { fail, pluginVersion } from '../command.ts'

export const command: Command = {
  group: 'init',
  action: 'workflow',
  summary: 'write .github/workflows/sdd-check.yml from the template pinned to this sdd version; an existing file keeps its triggers (--pr-only: pull requests only)',
  usage: '[--pr-only]',
  readOnly: false,
  run(ctx, _args, flags) {
    const version = pluginVersion(ctx)
    const tpl = ctx.readAbs(ctx.pluginRoot + '/skills/doctor/templates/sdd-check.yml.template')
    if (!version || tpl === null) return fail(2, 'the sdd plugin looks broken: plugin.json or the workflow template is unreadable')
    const existing = ctx.read(WORKFLOW_PATH)
    const r = workflowFrom(tpl, version, { prOnly: flags['pr-only'] === true ? true : undefined, existing })
    const before = existing
    ctx.write(WORKFLOW_PATH, r.text)
    return { ok: true, data: { path: WORKFLOW_PATH, version, prOnly: r.prOnly, replaced: before !== null && before !== r.text, previousVersion: r.previous } }
  },
}
