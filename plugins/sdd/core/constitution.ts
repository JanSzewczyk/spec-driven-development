// Constitution §2 (Run/build commands): one row of commands per project. Pure; used by the doctor
// rules (tools to probe) and the effective configuration (the board's Config pane).
import { sectionLines, stripComments } from './capabilities.ts'
import { COMMAND_COLUMNS, COMMAND_COLUMN_ALIASES, COMMAND_NAME_ALIASES } from './formats.ts'

export type CommandRow = { project: string; path: string; commands: Record<string, string> }

function cell(v: string): string {
  return v.replace(/`/g, '').trim()
}

// The Markdown tables of a section, each as rows of cells without the `|---|` separator.
function tables(body: string): string[][][] {
  const out: string[][][] = []
  let open = false
  for (const line of body.split('\n')) {
    if (!/^\s*\|/.test(line)) {
      open = false
      continue
    }
    if (!open) out.push([])
    open = true
    const cells = line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim())
    if (!cells.every((c) => /^:?-*:?$/.test(c))) out[out.length - 1].push(cells)
  }
  return out.filter((t) => t.length > 0)
}

// The invocation of a `Command | Invocation | Purpose` row: its first backticked span, else the cell.
const invocation = (v: string) => cell(v.match(/`([^`]+)`/)?.[1] ?? v)

// Command rows come from the section's first `Project` table, else its first `Command` table; other
// tables in the section are notes.
export function parseCommandTable(constitution: string): CommandRow[] | null {
  const body = sectionLines(constitution, (t) => /run\s*\/\s*build/i.test(t))
  if (!body) return null
  const all = tables(stripComments(body.join('\n')))
  const headerOf = (t: string[][]) => t[0].map((h) => cell(h).toLowerCase())
  const perProject = all.find((t) => /project/.test(headerOf(t)[0] ?? ''))
  if (perProject) {
    const cols = headerOf(perProject).map((h) => COMMAND_COLUMN_ALIASES[h] ?? h)
    return perProject.slice(1).map((r) => {
      const commands: Record<string, string> = {}
      for (const name of COMMAND_COLUMNS) {
        const i = cols.indexOf(name)
        commands[name] = i >= 0 ? cell(r[i] ?? '') : ''
      }
      const pathAt = cols.indexOf('path')
      return { project: cell(r[0] ?? ''), path: pathAt >= 0 ? cell(r[pathAt] ?? '') : '', commands }
    })
  }
  const list = all.find((t) => headerOf(t).some((h) => /command/.test(h)))
  if (!list) return null
  // A list of commands for one project, `root`: `Command | Invocation | Purpose`, or `Command | Purpose`.
  const commands: Record<string, string> = {}
  for (const name of COMMAND_COLUMNS) commands[name] = ''
  const header = headerOf(list)
  const runAt = header.findIndex((h) => /invocation|^run|runs|script/.test(h))
  const data = list.slice(1)
  if (runAt > 0) {
    for (const name of COMMAND_COLUMNS) {
      for (const alias of [name, ...(COMMAND_NAME_ALIASES[name] ?? [])]) {
        const row = data.find((r) => cell(r[0] ?? '').toLowerCase() === alias)
        if (row) {
          commands[name] = invocation(row[runAt] ?? '')
          break
        }
      }
    }
  } else {
    const test = data.find((r) => /\btest/i.test(r.join(' ')) && !/coverage|typecheck|lint/i.test(r.join(' ')))
    if (test) commands.test = cell(test[0] ?? '')
  }
  return [{ project: 'root', path: '.', commands }]
}

// First executable of a command, after `cd <dir> &&` and leading `VAR=value` words.
export function commandOf(command: string): { dir: string | null; exe: string } | null {
  let rest = command.trim()
  let dir: string | null = null
  for (;;) {
    const m = rest.match(/^cd\s+(\S+)\s*&&\s*/)
    if (!m) break
    dir = m[1]
    rest = rest.slice(m[0].length)
  }
  const tokens = rest.split(/\s+/).filter((t) => t !== '' && !/^[A-Za-z_][A-Za-z0-9_]*=/.test(t))
  return tokens.length > 0 ? { dir, exe: tokens[0] } : null
}

