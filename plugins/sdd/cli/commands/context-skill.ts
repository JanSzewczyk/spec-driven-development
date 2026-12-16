// `sdd context <skill> [<argument>]`: what a skill reads before its first step, in one call.
import { renderContext, skillContext, SKILLS } from '../../core/context.ts'
import { fail } from '../command.ts'
import type { Command } from '../command.ts'

export const command: Command = {
  group: 'context',
  action: '*',
  summary: `the feature, its documents and statuses, the configuration and §2 commands a skill uses, the references to read now, or why it must stop (${SKILLS.join(', ')})`,
  usage: '<skill> [<argument>]',
  readOnly: true,
  run(ctx, args) {
    if (!args[0]) return fail(1, `give a skill: ${SKILLS.join(', ')}`)
    const caps = ctx.capabilities()
    const r = skillContext({
      skill: args[0],
      arg: args.slice(1).join(' '),
      branch: ctx.branch(),
      features: ctx.features(),
      capabilities: caps.yml,
      legacyCapabilities: caps.md,
      constitution: ctx.read('specs/constitution.md'),
      template: ctx.exists('specs/template.md'),
      pluginRoot: ctx.pluginRoot,
      research: (slug) => ctx.list(`specs/${slug}/research`).filter((e) => !e.dir).map((e) => e.name),
    })
    if ('error' in r) return fail(1, r.error)
    const { next, ...rest } = r
    // A stop is a normal answer (the skill reads it), so it exits 0 with the STOP line.
    return { ok: true, data: { ...rest, ...(next ? { next } : {}) }, text: renderContext(r) }
  },
}
