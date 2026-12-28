// Sections of the SDD Markdown documents by heading: the plan sections a task names, the spec's
// Summary and edge cases, constitution §2 / §5 / §6. Pure.
import { stripComments } from './capabilities.ts'

export type Section = { level: number; title: string; body: string }

// Every `#`..`####` heading with the text up to the next heading of the same or a higher level.
export function sections(text: string): Section[] {
  const lines = text.split('\n')
  const heads: { level: number; title: string; line: number }[] = []
  let fence = false
  lines.forEach((l, i) => {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence
    const m = !fence && l.match(/^(#{1,4})\s+(.*?)\s*#*\s*$/)
    if (m) heads.push({ level: m[1].length, title: m[2], line: i })
  })
  return heads.map((h, n) => {
    const next = heads.slice(n + 1).find((o) => o.level <= h.level)
    return { level: h.level, title: h.title, body: lines.slice(h.line + 1, next ? next.line : lines.length).join('\n').trim() }
  })
}

const norm = (t: string) => t.toLowerCase().replace(/[`*_⛔🚫]/g, '').replace(/^\d+[.)]\s*/, '').replace(/\s+/g, ' ').trim()

// The first section whose title contains `name` (case, numbering and emphasis ignored).
export function findSection(text: string, name: string, level?: number): Section | null {
  const want = norm(name)
  return sections(text).find((s) => (level === undefined || s.level === level) && norm(s.title).includes(want)) ?? null
}

// `## 5. WHAT NOT TO DO` → the section numbered 5 at level 2.
export function numberedSection(text: string, n: number): Section | null {
  return sections(text).find((s) => s.level === 2 && new RegExp('^' + n + '[.)]?\\s').test(s.title.trim())) ?? null
}

// Body text without HTML comments and with no runs of blank lines.
// Trailing `---` rules are dropped line by line (a regex over the whole tail can backtrack exponentially).
export function tidy(body: string): string {
  const lines = stripComments(body).trimEnd().split('\n')
  while (lines.length > 1 && lines[lines.length - 1].trim() === '---') {
    lines.pop()
    while (lines.length > 1 && lines[lines.length - 1].trim() === '') lines.pop()
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

// Bullets of a body that are not template placeholders (`?`, `...`, `<role>`).
export function realBullets(body: string): string[] {
  return tidy(body)
    .split('\n')
    .filter((l) => /^\s*[-*]\s/.test(l))
    .map((l) => l.replace(/^\s*[-*]\s+/, '').trim())
    .filter((t) => t !== '' && !/^(\?|\.\.\.|…)$/.test(t) && !/<[^>]+>/.test(t))
}

// A rule may be written as a blockquote (the shape of the template's sample): its `> ` is dropped so
// the heading counts. The quote right under an "Example" heading is that sample, not a rule.
function unquoteRules(body: string): string {
  const out: string[] = []
  const lines = body.split('\n')
  let example = false
  for (let i = 0; i < lines.length; ) {
    if (!/^\s{0,3}>/.test(lines[i])) {
      if (/^#{1,4}\s/.test(lines[i])) example = /example|template/i.test(lines[i])
      out.push(lines[i++])
      continue
    }
    const quote: string[] = []
    while (i < lines.length && /^\s{0,3}>/.test(lines[i])) quote.push(lines[i++])
    const plain = quote.map((l) => l.replace(/^\s{0,3}>[ \t]?/, ''))
    if (!plain.some((l) => /^###\s/.test(l))) out.push(...quote)
    else if (!example) out.push(...plain, '')
    example = false
  }
  return out.join('\n')
}

// Constitution §5: the `### DO NOT …` entries with their text; the template's example is left out.
export function rulesOf(constitution: string): { title: string; body: string }[] {
  const five = numberedSection(constitution, 5) ?? findSection(constitution, 'WHAT NOT TO DO', 2)
  if (!five) return []
  return sections(unquoteRules(stripComments(five.body)))
    .filter((s) => s.level === 3 && !/example|template/i.test(s.title))
    .map((s) => ({ title: s.title.trim(), body: tidy(s.body) }))
}
