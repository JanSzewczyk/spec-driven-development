// `sdd review run`: opens specs/<slug>/review/run-<n>/ and says which report file each agent gets.
import { loadCapabilities } from '../../core/capabilities.ts'
import { evidenceIgnore, evidenceMode, evidenceRoot, renderRun, reportHeader, runAgents, runDir, runNumbers } from '../../core/evidence.ts'
import type { RunPlan } from '../../core/evidence.ts'
import { porcelainPaths } from '../../core/review.ts'
import { featureFor, isResult } from '../command.ts'
import type { Command, Ctx } from '../command.ts'

const hasFiles = (ctx: Ctx, dir: string): boolean => ctx.list(dir).some((e) => !e.dir || hasFiles(ctx, `${dir}/${e.name}`))

export const command: Command = {
  group: 'review',
  action: 'run',
  summary: 'open the next specs/<slug>/review/run-<n>/ (an empty last one is used again) and its .gitignore (review.evidence); per agent the report file, its first line and the evidence folder',
  usage: '[--feature <slug>]',
  readOnly: false,
  run(ctx, _args, flags) {
    const feature = featureFor(ctx, flags)
    if (isResult(feature)) return feature
    const c = ctx.capabilities()
    const caps = loadCapabilities(c.yml, c.md)
    const root = evidenceRoot(feature.slug)
    const runs = runNumbers(ctx.list(root).filter((e) => e.dir).map((e) => e.name))
    const last = runs.at(-1) ?? 0
    const run = last && !hasFiles(ctx, runDir(feature.slug, last)) ? last : last + 1
    const before = runs.filter((n) => n < run).at(-1)
    const dir = runDir(feature.slug, run)
    const evidence = evidenceMode(caps)
    const head = ctx.run(['git', 'rev-parse', '--short', 'HEAD'])
    const status = ctx.run(['git', 'status', '--porcelain'])
    const dirty = status?.exitCode === 0 && porcelainPaths(status.stdout).some((f) => !f.path.startsWith('specs/'))
    const sha = head?.exitCode === 0 ? head.stdout.trim() || null : null
    const date = new Date().toISOString().slice(0, 10)
    const agents = runAgents(caps, dir).map((a) => ({ ...a, header: reportHeader(a.agent, run, date, sha, dirty) }))
    ctx.mkdir(dir)
    for (const a of agents) if (a.role === 'check') ctx.mkdir(a.folder)
    ctx.write(`${root}/.gitignore`, evidenceIgnore(evidence, run))
    const plan: RunPlan = { run, dir, evidence, agents, previous: before ? runDir(feature.slug, before) : null }
    return { ok: true, data: { ...plan }, text: renderRun(plan) }
  },
}
