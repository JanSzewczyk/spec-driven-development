// The deterministic parts of `/sdd:doctor init`: the migration of older capabilities files, the sibling paths in .claude/settings.json and the sdd-check workflow.
// Text in, text out. Pure.
import { generatedPaths, headings, implementationProjects, isMap, parseCapabilities, parseLegacyCapabilities, reviewChecks, section, text as scalar } from './capabilities.ts'
import type { Capabilities, Project } from './capabilities.ts'
import { LEGACY_SECTIONS, SDD_FORMAT, WORKFLOW_MARKER } from './formats.ts'
import { removeYamlKey, renderScalar, setYamlList, setYamlScalar, wrapYamlScalar } from './yaml-edit.ts'
import type { YamlValue } from './yaml.ts'

const QUOTE_FIRST = /^[@*&!%|>[{"`]/

// A key or value as init writes it: quoted when it starts with a YAML indicator or holds `: ` / ` #`.
export function yamlText(v: string): string {
  return QUOTE_FIRST.test(v) || /: | #/.test(v) ? JSON.stringify(v) : renderScalar(v)
}

// The `projects:` block, one entry per project.
export function projectsBlock(projects: Project[]): string[] {
  if (projects.length === 0) return ['projects: []']
  const out = ['projects:']
  for (const p of projects) {
    out.push(`  - name: ${yamlText(p.name)}`)
    if (p.kind) out.push(`    kind: ${yamlText(p.kind)}`)
    out.push(`    path: ${yamlText(p.path || '.')}`)
    if (p.stack) out.push(`    stack: ${yamlText(p.stack)}`)
    if (p.repo) out.push('    repo: true')
  }
  return out
}

// Replaces the top-level `projects:` block (and the commented example lines right under it).
export function replaceProjects(yml: string, projects: Project[]): string {
  const lines = yml.split('\n')
  const at = lines.findIndex((l) => /^projects:/.test(l))
  const block = projectsBlock(projects)
  if (at < 0) return yml.trimEnd() + '\n\n' + block.join('\n') + '\n'
  let end = at + 1
  while (end < lines.length && (/^\s/.test(lines[end]) || /^#\s*[- ]/.test(lines[end])) && lines[end].trim() !== '') end++
  lines.splice(at, end - at, ...block)
  return lines.join('\n')
}

const ISOLATION_NOTE = '`isolation` was dropped: tasks run on the feature branch, independent ones at the same time (`implementation.parallel`).'

type Edit = { ok: true; text: string } | { ok: false; error: string }
const apply = (r: Edit, into: { text: string; errors: string[] }) => (r.ok ? (into.text = r.text) : into.errors.push(r.error))

export type Migration = { text: string; moved: string[]; dropped: string[]; notes: string[]; errors: string[] }

// Format-2 capabilities.md → capabilities.yml, starting from the template (version already filled in).
export function migrateLegacy(md: string, template: string): Migration {
  const caps = parseLegacyCapabilities(md)
  const out = { text: replaceProjects(template, caps.projects), errors: [] as string[] }
  const moved: string[] = caps.projects.length ? [`projects (${caps.projects.length})`] : []
  const notes: string[] = []
  const set = (path: string[], v: string) => {
    apply(setYamlScalar(out.text, path, v), out)
    moved.push(path.join('.'))
  }
  const impl = section(caps, 'implementation')
  if (scalar(impl.default)) set(['implementation', 'default', 'code'], scalar(impl.default))
  if (isMap(impl.projects)) for (const [k, v] of Object.entries(impl.projects)) if (scalar(v)) set(['implementation', 'projects', k, 'code'], scalar(v))
  if (/^\s*isolation:\s*worktree\b/m.test(md)) notes.push(ISOLATION_NOTE)
  if (/^\s*commit:\s*off\b/m.test(md)) notes.push('`commit: off` was dropped: tasks are now committed one by one.')
  const act = section(caps, 'actions')
  for (const [k, v] of Object.entries(act)) if (scalar(v)) set(['actions', k], scalar(v))
  const rev = section(caps, 'review')
  for (const k of ['tests', 'publish', 'default', 'ci']) if (scalar(rev[k])) set(['review', k], scalar(rev[k]))
  if (isMap(rev.projects)) for (const [k, v] of Object.entries(rev.projects)) if (scalar(v)) set(['review', 'projects', k], scalar(v))
  const checks = reviewChecks(caps)
  if (checks.length) {
    apply(setYamlList(out.text, ['review', 'checks'], checks), out)
    moved.push('review.checks')
  }
  const gen = generatedPaths(caps)
  if (gen.length) {
    out.text = replaceList(out.text, 'generated', gen)
    moved.push('generated')
  }
  const known = new Set(Object.values(LEGACY_SECTIONS))
  const dropped = headings(md).map((h) => h.title).filter((t) => !known.has(t) && !/^capabilities/i.test(t))
  if (/^\s*ui:/m.test(md)) dropped.push('ui:')
  return { text: out.text, moved, dropped, notes, errors: out.errors }
}

// A top-level block list (`generated:`) replaced by these items, each in double quotes.
function replaceList(yml: string, key: string, items: string[]): string {
  const lines = yml.split('\n')
  const at = lines.findIndex((l) => new RegExp('^' + key + ':').test(l))
  const block = [lines[at] ?? `${key}:`, ...items.map((g) => `  - ${JSON.stringify(g)}`)]
  if (at < 0) return yml.trimEnd() + '\n\n' + block.join('\n') + '\n'
  let end = at + 1
  while (end < lines.length && /^\s+(-|#)/.test(lines[end])) end++
  lines.splice(at, end - at, ...block)
  return lines.join('\n')
}

// A format-3 file: single implementation values become `code:` mappings, `isolation` / `merge` /
// `commit` are removed, missing top-level keys come from the template, `format` is raised and the
// $schema comment points at this version.
export function repairCapabilities(yml: string, template: string, version: string): Migration {
  const caps: Capabilities = parseCapabilities(yml)
  const out = { text: yml, errors: [] as string[] }
  const moved: string[] = []
  const dropped: string[] = []
  const notes: string[] = []
  const impl = section(caps, 'implementation')
  const wrap = (path: string[], v: YamlValue | undefined) => {
    if (!scalar(v)) return
    const next = wrapYamlScalar(out.text, path, 'code')
    if (next === out.text) return void out.errors.push(`${path.join('.')}: write "${scalar(v)}" under \`code:\` by hand`)
    out.text = next
    moved.push(`${path.join('.')} → ${path.join('.')}.code`)
  }
  wrap(['implementation', 'default'], impl.default)
  for (const [k, v] of implementationProjects(caps)) wrap(['implementation', 'projects', k], v)
  if (isMap(impl.isolation) || scalar(impl.isolation) === 'worktree') notes.push(ISOLATION_NOTE)
  for (const k of ['isolation', 'merge', 'commit']) {
    if (!(k in impl)) continue
    if (k === 'commit' && scalar(impl.commit) === 'off') notes.push('`commit: off` was dropped: tasks are now committed one by one.')
    out.text = removeYamlKey(out.text, ['implementation', k])
    dropped.push(`implementation.${k}`)
  }
  // The commented-out `isolation:` example of the format-3 template.
  out.text = out.text.replace(/^[ \t]*#[ \t]*isolation:.*\n(?:[ \t]*#[ \t]{3,}(?:worktree|merge|parallel):.*\n)*/m, '')
  // Missing top-level keys, in the template's order.
  const tpl = template.split('\n')
  const topKeys = tpl.map((l, i) => ({ k: l.match(/^([a-z_]+):/)?.[1], i })).filter((x): x is { k: string; i: number } => !!x.k)
  for (const { k, i } of topKeys) {
    if (new RegExp('^' + k + ':', 'm').test(out.text)) continue
    let end = i + 1
    while (end < tpl.length && (/^\s/.test(tpl[end]) || /^#\s/.test(tpl[end])) && tpl[end].trim() !== '') end++
    out.text = out.text.trimEnd() + '\n\n' + tpl.slice(i, end).join('\n') + '\n'
    moved.push(`added ${k}`)
  }
  if (caps.format < SDD_FORMAT) {
    apply(setYamlScalar(out.text, ['format'], String(SDD_FORMAT)), out)
    moved.push(`format ${caps.format} → ${SDD_FORMAT}`)
  }
  out.text = out.text.replace(/(spec-driven-development\/)(?:sdd--)?v[\d.]+(\/plugins\/sdd\/schemas\/capabilities\.schema\.json)/, `$1v${version}$2`)
  return { text: out.text, moved, dropped, notes, errors: out.errors }
}

// .claude/settings.json with these paths in permissions.additionalDirectories (appended, never
// removed or reordered). null text: the file is missing. Malformed JSON is refused.
export function settingsWithDirs(text: string | null, dirs: string[]): { ok: true; text: string; added: string[] } | { ok: false; error: string } {
  let doc: any = { $schema: 'https://json.schemastore.org/claude-code-settings' }
  if (text !== null && text.trim() !== '') {
    try {
      doc = JSON.parse(text)
    } catch {
      return { ok: false, error: '`.claude/settings.json` is malformed JSON — refusing to touch it. Fix it and re-run `/sdd:doctor init`.' }
    }
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return { ok: false, error: '`.claude/settings.json` is not a JSON object — refusing to touch it.' }
  }
  doc.permissions = doc.permissions && typeof doc.permissions === 'object' ? doc.permissions : {}
  const list: string[] = Array.isArray(doc.permissions.additionalDirectories) ? doc.permissions.additionalDirectories : []
  const added = dirs.filter((d) => !list.includes(d))
  doc.permissions.additionalDirectories = [...list, ...added]
  return { ok: true, text: JSON.stringify(doc, null, 2) + '\n', added }
}

// The sdd-check workflow from its template: the version pinned; `prOnly` drops the push and schedule
// triggers. An existing file keeps the user's trigger choice (no `push:` → pull requests only).
export function workflowFrom(template: string, version: string, opts: { prOnly?: boolean; existing?: string | null } = {}): { text: string; prOnly: boolean; previous: number | null } {
  const prev = opts.existing ? Number(opts.existing.match(WORKFLOW_MARKER)?.[1] ?? 0) : null
  const prOnly = opts.prOnly ?? (opts.existing ? !/^\s+push:/m.test(opts.existing) : false)
  let text = template.replace(/\{\{sdd_version\}\}/g, version)
  if (prOnly) {
    const lines = text.split('\n')
    const drop = (key: string) => {
      const at = lines.findIndex((l) => new RegExp('^  ' + key + ':').test(l))
      if (at < 0) return
      let end = at + 1
      while (end < lines.length && /^ {4,}/.test(lines[end])) end++
      lines.splice(at, end - at)
    }
    drop('push')
    drop('schedule')
    text = lines.join('\n')
  }
  return { text, prOnly, previous: prev }
}
