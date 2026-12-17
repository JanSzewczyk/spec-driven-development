// `sdd research brief <agent> [--project <name>]`: the four-part brief of a research agent for the
// current feature, the note file and its first line (date and HEAD sha, for the staleness check).
import { loadCapabilities, planningAgents } from '../../core/capabilities.ts'
import { renderResearchBrief, researchBrief } from '../../core/research.ts'
import { featureFor, fail, isResult } from '../command.ts'
import type { Command } from '../command.ts'

export const command: Command = {
  group: 'research',
  action: 'brief',
  summary: 'the brief of a research agent (codebase-surveyor, history-analyst, docs-researcher, risk-analyst or a planning.agents entry): feature Summary and AC, project, sources, boundaries, the note file and its header line',
  usage: '<agent> [--project <name>] [--feature <slug>]',
  readOnly: true,
  run(ctx, args, flags) {
    if (args.length !== 1) return fail(1, 'usage: sdd research brief <agent> [--project <name>]')
    if (flags.project === true) return fail(1, '--project needs a project name')
    const feature = featureFor(ctx, flags)
    if (isResult(feature)) return feature
    if (feature.spec === null) return fail(2, `specs/${feature.slug}/spec.md is missing`)
    const c = ctx.capabilities()
    const caps = loadCapabilities(c.yml, c.md)
    // The sha of the repository the note's paths live in: a sibling project's own checkout.
    const sibling = caps?.projects.find((p) => p.repo && p.name === flags.project)
    const head = ctx.run(['git', 'rev-parse', '--short', 'HEAD'], sibling?.path)
    const r = researchBrief({
      agent: args[0],
      project: typeof flags.project === 'string' ? flags.project : null,
      slug: feature.slug,
      spec: feature.spec,
      sourceMd: ctx.exists(`specs/${feature.slug}/research/source.md`),
      projects: caps?.projects ?? [],
      extra: caps ? planningAgents(caps) : [],
      date: new Date().toISOString().slice(0, 10),
      sha: head && head.exitCode === 0 ? head.stdout.trim() || null : null,
    })
    if (!r.ok) return fail(2, r.error)
    return { ok: true, data: { ...r.brief }, text: renderResearchBrief(r.brief) }
  },
}
