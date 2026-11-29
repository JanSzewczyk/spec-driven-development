// Glob matching for the `generated` globs of capabilities.yml and a task's `files:`. Pure.
// `**` crosses directories, `*` and `?` stay inside one; `{a,b}` alternatives. A pattern without a
// slash also matches the file name at any depth (`*.snap`), as git and the agents read them.

const cache = new Map<string, RegExp>()

export function globToRegExp(glob: string): RegExp {
  const hit = cache.get(glob)
  if (hit) return hit
  let re = ''
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]
    if (c === '*') {
      if (glob[i + 1] === '*') {
        const slash = glob[i + 2] === '/'
        re += slash ? '(?:.*/)?' : '.*'
        i += slash ? 2 : 1
      } else re += '[^/]*'
    } else if (c === '?') re += '[^/]'
    else if (c === '{') {
      const end = glob.indexOf('}', i)
      if (end < 0) re += '\\{'
      else {
        re += '(?:' + glob.slice(i + 1, end).split(',').map((p) => p.replace(/[.+^$()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')).join('|') + ')'
        i = end
      }
    } else re += c.replace(/[.+^$()|[\]\\]/g, '\\$&')
  }
  const out = new RegExp('^' + re + '$')
  cache.set(glob, out)
  return out
}

const clean = (p: string) => p.trim().replace(/^\.\//, '').replace(/^["'`]|["'`]$/g, '')

export function matchesGlob(path: string, glob: string): boolean {
  const g = clean(glob)
  if (g === '') return false
  const p = clean(path)
  if (g.endsWith('/')) return p.startsWith(g)
  if (globToRegExp(g).test(p)) return true
  if (!/[*?{]/.test(g) && p.startsWith(g + '/')) return true // a directory
  return !g.includes('/') && globToRegExp(g).test(p.split('/').pop() ?? '')
}

export const matchesAny = (path: string, globs: string[]) => globs.some((g) => matchesGlob(path, g))

// A task's `files:` value (`a.ts, src/b/**`, backticks allowed) → its paths and globs.
export function fileList(value: string | undefined): string[] {
  return (value ?? '').split(/[,\s]+/).map(clean).filter((x) => x !== '' && !/^(none|—|-)$/i.test(x))
}
