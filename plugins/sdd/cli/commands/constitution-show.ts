// `sdd constitution show [--section 2|5|6]`: the parts of specs/constitution.md the skills use.
import { parseCommandTable } from '../../core/constitution.ts'
import { numberedSection, rulesOf, tidy } from '../../core/markdown.ts'
import { fail } from '../command.ts'
import type { Command } from '../command.ts'

export const command: Command = {
  group: 'constitution',
  action: 'show',
  summary: 'constitution §2 commands per project, §5 WHAT NOT TO DO rules, §6 testing and coverage targets; --section picks one',
  usage: '[--section 2|5|6] [--project <name>]',
  readOnly: true,
  run(ctx, _args, flags) {
    const text = ctx.read('specs/constitution.md')
    if (text === null) return fail(2, 'specs/constitution.md is missing. Run `/sdd:doctor init` first.')
    const want = typeof flags.section === 'string' ? [Number(flags.section)] : [2, 5, 6]
    if (want.some((n) => ![2, 5, 6].includes(n))) return fail(1, '--section is 2, 5 or 6')
    const project = typeof flags.project === 'string' ? flags.project : null
    const data: Record<string, unknown> = {}
    const out: string[] = []
    if (want.includes(2)) {
      const rows = (parseCommandTable(text) ?? []).filter((r) => !project || r.project === project)
      data.commands = rows
      out.push('## §2 Commands', ...(rows.length ? rows.map((r) => `- ${r.project}${r.path ? ` (\`${r.path}\`)` : ''}: ${Object.entries(r.commands).filter(([, v]) => v).map(([k, v]) => `${k} \`${v}\``).join(' · ') || 'none'}`) : ['- none']))
    }
    if (want.includes(5)) {
      const rules = rulesOf(text)
      data.rules = rules
      out.push('', '## §5 WHAT NOT TO DO', ...(rules.length ? rules.map((r) => `### ${r.title}\n${r.body}`) : ['- no entries yet']))
    }
    if (want.includes(6)) {
      const six = numberedSection(text, 6)
      data.testing = six ? tidy(six.body) : null
      out.push('', `## §6 ${six?.title.replace(/^6[.)]?\s*/, '') ?? 'Testing'}`, six ? tidy(six.body) : '- missing')
    }
    return { ok: true, data, text: out.join('\n').trim() }
  },
}
