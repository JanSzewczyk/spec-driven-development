// `sdd review collect`: evidence an agent left in a temp folder moves next to its report, links fixed.
import { collectEvidence, evidenceRoot, runDir, runNumbers } from '../../core/evidence.ts'
import { featureFor, fail, isResult } from '../command.ts'
import type { Command } from '../command.ts'

export const command: Command = {
  group: 'review',
  action: 'collect',
  summary: 'the last review run: copy the evidence its reports cite in a temp folder next to them, make the links relative, list the reports and the evidence that is missing',
  usage: '[--feature <slug>]',
  readOnly: false,
  run(ctx, _args, flags) {
    const feature = featureFor(ctx, flags)
    if (isResult(feature)) return feature
    const run = runNumbers(ctx.list(evidenceRoot(feature.slug)).filter((e) => e.dir).map((e) => e.name)).at(-1)
    if (!run) return fail(2, `${evidenceRoot(feature.slug)}/ has no run: start one with \`sdd review run\``)
    const dir = runDir(feature.slug, run)
    const paths = ctx.list(dir).flatMap((e) => (e.dir ? [`${dir}/${e.name}/report.md`] : e.name.endsWith('.md') ? [`${dir}/${e.name}`] : [])).sort()
    const reports: { report: string; copied: string[]; missing: string[] }[] = []
    for (const report of paths) {
      const text = ctx.read(report)
      if (text === null) continue
      const r = collectEvidence({
        root: ctx.root,
        dir,
        report,
        text,
        exists: (p) => ctx.exists(p),
        files: (p) => {
          const entries = ctx.list(p)
          return entries.length ? entries.filter((e) => !e.dir).map((e) => e.name) : null
        },
      })
      const failed = r.copies.filter((x) => !ctx.copy(x.from, x.to))
      if (failed.length) return fail(2, `could not copy ${failed.map((x) => x.from).join(', ')}: ${report} is unchanged`)
      ctx.write(report, r.text)
      reports.push({ report, copied: r.copies.map((x) => x.to), missing: r.missing })
    }
    const lines = reports.map((r) => `- \`${r.report}\`${r.copied.length ? ` · ${r.copied.length} file(s) copied` : ''}${r.missing.length ? ` · missing evidence: ${r.missing.join(', ')}` : ''}`)
    return { ok: true, data: { run, dir, reports }, text: [`# Review run ${run}: reports`, ...(lines.length ? lines : ['- none written yet'])].join('\n') }
  },
}
