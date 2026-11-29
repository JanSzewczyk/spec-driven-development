// `sdd init settings --add-dir <path>[,<path>…]`: sibling paths into .claude/settings.json.
import { loadCapabilities } from '../../core/capabilities.ts'
import { settingsWithDirs } from '../../core/init.ts'
import type { Command } from '../command.ts'
import { fail } from '../command.ts'

export const command: Command = {
  group: 'init',
  action: 'settings',
  summary: "append sibling repository paths (default: every `repo: true` project) to permissions.additionalDirectories in .claude/settings.json; malformed JSON is never touched",
  usage: '[--add-dir <path>[,<path>…]]',
  readOnly: false,
  run(ctx, _args, flags) {
    let dirs = typeof flags['add-dir'] === 'string' ? flags['add-dir'].split(',').map((s) => s.trim()).filter(Boolean) : []
    if (dirs.length === 0) {
      const c = ctx.capabilities()
      dirs = (loadCapabilities(c.yml, c.md)?.projects ?? []).filter((p) => p.repo).map((p) => p.path)
    }
    if (dirs.length === 0) return { ok: true, data: { added: [], note: 'no sibling repositories: .claude/settings.json left alone' } }
    const r = settingsWithDirs(ctx.read('.claude/settings.json'), dirs)
    if (!r.ok) return fail(2, r.error)
    if (r.added.length) ctx.write('.claude/settings.json', r.text)
    return { ok: true, data: { added: r.added } }
  },
}
