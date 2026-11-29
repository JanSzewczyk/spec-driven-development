// `sdd capabilities candidates`: installed skills and agents /sdd:capabilities can pick from.
import { enabledPlugins, frontmatter, installedFromRegistry, renderCandidates } from '../../core/candidates.ts'
import type { Candidate } from '../../core/candidates.ts'
import type { Command, Ctx } from '../command.ts'

function scan(ctx: Ctx, base: string, source: string, enabled: boolean | null, prefix: string, out: Candidate[]) {
  for (const e of ctx.list(base + '/skills')) {
    if (!e.dir) continue
    const fm = frontmatter(ctx.readAbs(`${base}/skills/${e.name}/SKILL.md`) ?? '')
    if (fm) out.push({ kind: 'skill', name: prefix + fm.name, description: fm.description, source, enabled })
  }
  for (const e of ctx.list(base + '/agents')) {
    if (e.dir || !e.name.endsWith('.md')) continue
    const fm = frontmatter(ctx.readAbs(`${base}/agents/${e.name}`) ?? '')
    if (fm) out.push({ kind: 'agent', name: prefix + fm.name, description: fm.description, source, enabled })
  }
}

export const command: Command = {
  group: 'capabilities',
  action: 'candidates',
  summary: 'skills and agents found in installed plugins (enabled or not), ~/.claude and .claude, with their descriptions',
  usage: '',
  readOnly: true,
  run(ctx) {
    const home = ctx.home()
    const out: Candidate[] = []
    const enabled = enabledPlugins(ctx.readAbs(home + '/.claude/settings.json'), ctx.read('.claude/settings.json'), ctx.read('.claude/settings.local.json'))
    for (const p of installedFromRegistry(ctx.readAbs(home + '/.claude/plugins/installed_plugins.json'))) {
      scan(ctx, p.path, `plugin ${p.key}`, enabled.has(p.key) ? enabled.get(p.key)! : null, p.name + ':', out)
    }
    scan(ctx, home + '/.claude', '~/.claude', true, '', out)
    scan(ctx, '.claude', '.claude', true, '', out)
    return { ok: true, data: { candidates: out }, text: renderCandidates(out) }
  },
}
