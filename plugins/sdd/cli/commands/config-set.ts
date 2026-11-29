// `sdd config set <key> <value>`: changes one value in specs/capabilities.yml, keeping comments
// and order; refused when the doctor's rules would flag the result. A list key (review.checks) takes
// --add / --remove, or the whole list comma-separated (`[]` empties it).
import { LIST_KEYS, setConfigList, setConfigValue } from '../../core/config-edit.ts'
import { CAPABILITIES_PATH } from '../../core/formats.ts'
import type { Command } from '../command.ts'
import { fail } from '../command.ts'

const items = (v: string) => v.replace(/^\[|\]$/g, '').split(',').map((s) => s.trim()).filter(Boolean)

export const command: Command = {
  group: 'config',
  action: 'set',
  summary: 'set one capabilities.yml value by dotted key (e.g. implementation.isolation.worktree.merge auto), validated; lists take --add / --remove',
  usage: '<key> <value> | <list-key> --add <v> | --remove <v>',
  readOnly: false,
  run(ctx, args, flags) {
    const key = args[0]
    const list = key !== undefined && LIST_KEYS.includes(key)
    const add = typeof flags.add === 'string' ? flags.add : null
    const remove = typeof flags.remove === 'string' ? flags.remove : null
    if (!key || (args.length < 2 && !(list && (add || remove)))) return fail(1, 'usage: sdd config set <key> <value>  (null clears a value); lists: --add <v> / --remove <v>')
    const { yml, md } = ctx.capabilities()
    if (yml === null) return fail(2, md !== null ? 'Run `/sdd:doctor init` to migrate specs/capabilities.md.' : 'specs/capabilities.yml is missing. Run `/sdd:doctor init`.')
    const value = args.slice(1).join(' ')
    const r = list
      ? setConfigList(yml, key, args.length > 1 ? { set: items(value) } : { add: add ? items(add) : [], remove: remove ? items(remove) : [] })
      : setConfigValue(yml, key, value)
    if (!r.ok) return fail(2, r.error)
    ctx.write(CAPABILITIES_PATH, r.text)
    return { ok: true, data: { key, previous: r.previous, value: list ? r.text.match(new RegExp(`^\\s*${key.split('.').pop()}:\\s*(\\[[^\\]]*\\])`, 'm'))?.[1] ?? value : value } }
  },
}
