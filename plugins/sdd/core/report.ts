// The SDD readiness report as /sdd:doctor check shows it, from the rules' Report. Pure.
import type { Report } from './check.ts'

const ICON = { pass: '✅', warn: '⚠️', fail: '❌' } as const
const HEAD = { READY: '✅ READY', PARTIAL: '⚠️ PARTIAL', NOT_READY: '❌ NOT READY' } as const

export function renderReport(r: Report, note?: string): string {
  const bar = r.checks.map((c) => (c.status === 'pass' ? '▰' : '▱')).join('')
  const projects = r.projects.map((p) => `\`${p.name}\`${p.stack ? ' ' + p.stack : ''}`).join(' · ')
  const out: string[] = ['# 🩺 SDD Readiness Report', '', `> **${HEAD[r.status]}** · ${r.passed}/${r.total} checks passed · \`${bar}\``]
  if (projects) out.push(`> **Projects:** ${projects}`)
  if (note) out.push(`> ${note}`)
  out.push('', '| # | Check | Status | Result |', '|:-:|-------|:------:|--------|')
  for (const c of r.checks) out.push(`| ${c.id} | ${c.name} | ${ICON[c.status]} | ${c.status === 'pass' ? c.summary : `${c.findings.length} finding(s)`} |`)
  const bad = r.checks.filter((c) => c.status !== 'pass')
  if (bad.length) {
    out.push('', '## Findings')
    for (const c of bad) out.push('', `**${c.id} · ${c.name}**`, ...c.findings.map((f) => `- ${ICON[f.level]} ${f.text} · ${f.fix === 'init' ? '🔧 init' : '✋ manual'}`))
  }
  const init = r.checks.flatMap((c) => c.findings.filter((f) => f.fix === 'init'))
  const manual = r.checks.flatMap((c) => c.findings.filter((f) => f.fix !== 'init'))
  out.push('', '## Next steps')
  if (init.length === 0 && manual.length === 0) out.push('1. `/sdd:spec feat <description>`')
  else {
    let n = 1
    if (init.length) out.push(`${n++}. \`/sdd:doctor init\` repairs: ${init.map((f) => f.text.split(/[:(]/)[0].trim()).join('; ')}`)
    for (const f of manual) out.push(`${n++}. ${f.text}`)
  }
  return out.join('\n')
}
