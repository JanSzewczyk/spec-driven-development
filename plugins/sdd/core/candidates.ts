// `sdd capabilities candidates`: the skills and agents /sdd:capabilities can choose from, read from
// installed plugins and the user's and project's .claude folders. Pure: the host lists and reads files.

export type Candidate = { kind: 'skill' | 'agent'; name: string; description: string; source: string; enabled: boolean | null }
export type PluginEntry = { key: string; name: string; path: string } // key: name@marketplace

// ~/.claude/plugins/installed_plugins.json → plugins with their install path (the newest one per key).
export function installedFromRegistry(json: string | null): PluginEntry[] {
  if (json === null) return []
  let doc: any
  try {
    doc = JSON.parse(json)
  } catch {
    return []
  }
  const out: PluginEntry[] = []
  const plugins = doc && typeof doc === 'object' && doc.plugins && typeof doc.plugins === 'object' ? doc.plugins : doc
  for (const [key, v] of Object.entries(plugins ?? {})) {
    const list = Array.isArray(v) ? v : [v]
    const last = list.filter((x: any) => x && typeof x.installPath === 'string').pop() as any
    if (last) out.push({ key, name: key.split('@')[0], path: last.installPath })
  }
  return out
}

// `enabledPlugins` of a settings.json: { "name@marketplace": true }.
export function enabledPlugins(...settings: (string | null)[]): Map<string, boolean> {
  const out = new Map<string, boolean>()
  for (const s of settings) {
    if (!s) continue
    try {
      const v = JSON.parse(s)?.enabledPlugins
      if (v && typeof v === 'object') for (const [k, on] of Object.entries(v)) out.set(k, on === true)
    } catch {
      // a malformed settings file says nothing about plugins
    }
  }
  return out
}

// `name:` and `description:` of a SKILL.md or agent file's YAML frontmatter.
export function frontmatter(text: string): { name: string; description: string } | null {
  const m = text.match(/^---\n([\s\S]*?)\n---/)
  if (!m) return null
  const lines = m[1].split('\n')
  const field = (k: string) => {
    const at = lines.findIndex((l) => new RegExp('^' + k + ':').test(l))
    if (at < 0) return ''
    const value = lines[at].slice(k.length + 1).trim()
    if (value !== '' && !/^[>|][-+]?$/.test(value)) return value.replace(/^["']|["']$/g, '')
    // A block scalar (`>`, `|`) or a value on the next lines: the indented lines that follow.
    const body: string[] = []
    for (const l of lines.slice(at + 1)) {
      if (!/^\s+\S/.test(l)) break
      body.push(l.trim())
    }
    return body.join(' ')
  }
  const name = field('name')
  return name ? { name, description: field('description') } : null
}

export function renderCandidates(list: Candidate[]): string {
  const out: string[] = ['# Candidates for capabilities.yml', '']
  if (list.length === 0) return out.concat('No skills or agents found outside this session.').join('\n')
  for (const kind of ['agent', 'skill'] as const) {
    const of = list.filter((c) => c.kind === kind)
    if (!of.length) continue
    out.push(`## ${kind === 'agent' ? 'Agents' : 'Skills'} (\`${kind}:<name>\`)`)
    for (const c of of) out.push(`- \`${c.name}\` · ${c.source}${c.enabled === false ? ' · installed, NOT enabled' : ''} — ${c.description.slice(0, 220)}`)
    out.push('')
  }
  return out.join('\n').trimEnd()
}
