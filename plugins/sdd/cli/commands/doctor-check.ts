// `sdd doctor check [--offline]`: the 7 readiness checks, as the doctor_check tool runs them.
import { runChecks } from '../../core/check.ts'
import { gather } from '../../core/gather.ts'
import { renderReport } from '../../core/report.ts'
import type { Command } from '../command.ts'

export const command: Command = {
  group: 'doctor',
  action: 'check',
  summary: 'the 7 SDD readiness checks (constitution, template, capabilities, git and gh, tooling, sibling repos, features) as the report /sdd:doctor shows',
  usage: '[--offline]',
  readOnly: true,
  async run(ctx, _args, flags) {
    const report = runChecks(await gather(ctx.io(), { mode: 'session', offline: flags.offline === true }))
    return { ok: true, data: report, text: renderReport(report) }
  },
}
