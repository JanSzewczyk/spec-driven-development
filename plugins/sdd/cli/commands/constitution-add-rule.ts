// `sdd constitution add-rule --title --why [--incident]`: appends a WHAT NOT TO DO entry to §5.
import { addRule } from '../../core/doc-edit.ts'
import type { Command } from '../command.ts'
import { fail } from '../command.ts'

export const command: Command = {
  group: 'constitution',
  action: 'add-rule',
  summary: 'append a `### DO NOT …` entry with **Why:** and **Incident:** after the existing §5 entries',
  usage: '--title "<what>" --why "<reason>" [--incident "<slug> — <date> — <what happened>"]',
  readOnly: false,
  run(ctx, _args, flags) {
    const s = (k: string) => (typeof flags[k] === 'string' ? (flags[k] as string) : '')
    if (!s('title') || !s('why')) return fail(1, 'usage: sdd constitution add-rule --title "<what>" --why "<reason>" [--incident "…"]')
    const text = ctx.read('specs/constitution.md')
    if (text === null) return fail(2, 'specs/constitution.md is missing. Run `/sdd:doctor init` first.')
    const r = addRule(text, { title: s('title'), why: s('why'), incident: s('incident') })
    if (!r.ok) return fail(2, r.error)
    ctx.write('specs/constitution.md', r.text)
    return { ok: true, data: { added: r.title } }
  },
}
