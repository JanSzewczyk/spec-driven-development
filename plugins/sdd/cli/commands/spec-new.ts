// `sdd spec new <type> <description…>`: specs/<slug>/spec.md from specs/template.md for the current branch.
import { newSpec, slugOfBranch, titleCase, TYPES } from '../../core/doc-edit.ts'
import { featurePath } from '../../core/features.ts'
import type { Command } from '../command.ts'
import { fail } from '../command.ts'

export const command: Command = {
  group: 'spec',
  action: 'new',
  summary: 'create specs/<slug>/spec.md from specs/template.md: title, slug (from the branch), type, author, date and **Branch:** filled in',
  usage: '<feat|fix|chore|refactor|docs> <description…> [--branch <name>]',
  readOnly: false,
  run(ctx, args, flags) {
    const words = [...args]
    const type = TYPES.includes(words[0]) ? words.shift()! : 'feat'
    const description = words.join(' ').trim()
    if (!description) return fail(1, 'usage: sdd spec new <type> <description…>')
    const template = ctx.read('specs/template.md')
    if (template === null) return fail(2, 'specs/template.md is missing. Run `/sdd:doctor init` first.')
    const branch = typeof flags.branch === 'string' ? flags.branch : ctx.branch()
    if (!branch) return fail(2, 'no current branch: create the feature branch first')
    const slug = slugOfBranch(branch)
    if (!slug) return fail(2, `cannot derive a slug from branch "${branch}"`)
    const path = featurePath(slug, 'spec')
    if (ctx.exists(path)) return fail(2, `${path} already exists`)
    const clash = ctx.features().find((f) => f.spec && new RegExp(`^\\*\\*Branch:\\*\\*\\s*${branch.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}\\s*$`, 'm').test(f.spec))
    if (clash) return fail(2, `specs/${clash.slug}/spec.md already has **Branch:** ${branch}`)
    const author = ctx.run(['git', 'config', 'user.name'])?.stdout.trim() ?? ''
    const text = newSpec(template, { title: titleCase(description), slug, type, author, date: new Date().toISOString().slice(0, 10), branch })
    ctx.write(path, text)
    return { ok: true, data: { path, slug, branch, title: titleCase(description), type } }
  },
}
