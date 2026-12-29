// review.md for the skills: the verdict and what blocks it (`sdd review show`), what READY publishes
// (files to stage, commit and PR titles, PR body), and the AC ids still free in spec.md. Pure.
import { findSection, tidy } from './markdown.ts'
import { parseSpec, withoutEvidence } from './parse.ts'
import type { ReviewDetail } from './parse.ts'

export type Publish = {
  stage: string[] // uncommitted files of the feature: specs/<slug>/ and the task files
  other: string[] // other uncommitted or untracked files: never staged without asking
  commitTitle: string
  trailer: string
  prTitle: string
  prBody: string
  prBase: string // the stack parent the PR targets; '' = the default branch
}

// `git status --porcelain` → paths (a rename keeps the new path).
export function porcelainPaths(out: string): { path: string; untracked: boolean }[] {
  return out
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((l) => ({ path: l.slice(3).split(' -> ').pop()!.replace(/^"|"$/g, ''), untracked: l.startsWith('??') }))
}

export function publishPlan(input: { slug: string; epic: string; spec: string; plan: string | null; porcelain: string; changedByTasks: string[]; detail: ReviewDetail | null; prBase?: string; evidence?: string | null }): Publish {
  const s = parseSpec(input.spec)
  const summary = tidy(findSection(input.spec, 'Summary', 2)?.body ?? '').replace(/\s+/g, ' ')
  const first = (summary.match(/^[^.!?]*[.!?]?/)?.[0] ?? summary).replace(/[.!?]$/, '').trim()
  const lower = first ? first.charAt(0).toLowerCase() + first.slice(1) : s.title.toLowerCase()
  const type = /^(feat|fix|chore|refactor|docs)$/.test(s.type) ? s.type : 'feat'
  const title = `${type}(${input.slug}): ${lower}`.slice(0, 100)
  const stage: string[] = []
  const other: string[] = []
  for (const { path } of porcelainPaths(input.porcelain)) {
    if (path.startsWith(`specs/${input.slug}/`) || input.changedByTasks.includes(path)) stage.push(path)
    else other.push(path)
  }
  const approach = input.plan ? tidy(findSection(input.plan, 'High-level approach', 2)?.body ?? '') : ''
  const tests = input.detail?.tests.map((t) => `- ${t.project}: ${t.text}${t.passed === null ? '' : t.passed ? ' — pass' : ' — fail'}`) ?? []
  // Evidence paths are relative to review.md: dead links in a PR body.
  const followUps = input.detail?.followUps.map((f) => `- ${withoutEvidence(f)}`) ?? []
  const body = [
    '## Summary',
    summary || s.title,
    '',
    '## Changes',
    approach || '(see plan.md)',
    '',
    '## Tests',
    ...(tests.length ? tests : ['(see review.md)']),
    ...(followUps.length ? ['', '## Follow-ups', 'Found by the review, older than this change and not fixed here:', ...followUps] : []),
    '',
    `Spec: \`specs/${input.slug}/spec.md\` · Review: \`specs/${input.slug}/review.md\`${input.evidence ? ` · Reports: \`${input.evidence}/\`` : ''}`,
  ].join('\n')
  return { stage, other, commitTitle: title, trailer: `Epic: ${input.epic}`, prTitle: title, prBody: body, prBase: input.prBase ?? '' }
}

export function renderReview(d: ReviewDetail, p: Publish | null): string {
  const out: string[] = ['# Review', '', `**Verdict:** ${d.verdict ?? 'none'}${d.ac ? ` · ${d.ac.met}/${d.ac.total} AC met${d.ac.note ? ` (${d.ac.note})` : ''}` : ''}`]
  if (d.tests.length) out.push('', '## Tests', ...d.tests.map((t) => `- ${t.project}: ${t.text}${t.passed === null ? '' : t.passed ? ' — pass' : ' — fail'}`))
  if (d.rules.violated.length) out.push('', '## Constitution rules violated', ...d.rules.violated.map((r) => `- ${r.text}${r.at ? ` (${r.at})` : ''}`))
  const failing = d.audits.filter((a) => a.result !== 'PASS')
  if (failing.length) out.push('', '## Audits not passed', ...failing.map((a) => `- ${a.name}: ${a.result ?? '?'}${a.note ? ` — ${a.note}` : ''}${a.findings.length ? '\n' + a.findings.map((f) => `  - ${f.severity}: ${f.text}${f.at ? ` (${f.at})` : ''}`).join('\n') : ''}`))
  out.push('', '## Blockers', ...(d.blockers.length ? d.blockers.map((b, i) => `${i + 1}. ${b.mustFix ? 'must fix' : 'acceptable'}: ${b.text}${b.check ? ` — ${b.check}` : ''}${b.task ? ` · ${b.task}` : ''}${b.evidence ? ` · evidence: ${b.evidence.join(', ')}` : ''}`) : ['- none']))
  if (d.accepted.length) out.push('', '## Accepted', ...d.accepted.map((a) => `- ${a}`))
  if (d.followUps.length) out.push('', '## Follow-ups (pre-existing, not blocking)', ...d.followUps.map((f) => `- ${f}`))
  if (p) {
    out.push('', '## Publish (READY)', `Commit: \`${p.commitTitle}\` + trailer \`${p.trailer}\``, `PR title: \`${p.prTitle}\``, ...(p.prBase ? [`PR base: \`${p.prBase}\` (stack parent, not the default branch)`] : []), '', 'Stage exactly:', ...(p.stage.length ? p.stage.map((f) => `- ${f}`) : ['- nothing (no commit)']))
    if (p.other.length) out.push('', 'Not the feature\'s (never staged without asking):', ...p.other.map((f) => `- ${f}`))
    out.push('', 'PR body:', '```markdown', p.prBody, '```')
  }
  return out.join('\n')
}

// The next acceptance criterion id: one above every id in spec.md now and in its history (`git log
// -p -- spec.md`), so a dropped id is never given out again. The template's placeholder lines
// (`AC1: given input X → …`, `AC2: ...`) do not count: clarify replaces them.
export function nextAcId(spec: string, history: string): string {
  const nums = `${spec}\n${history}`
    .split('\n')
    .filter((l) => !/:\s*\.\.\.\s*$|given input X/.test(l))
    .flatMap((l) => [...l.matchAll(/\bAC(\d+)\b/g)].map((m) => Number(m[1])))
  return `AC${(nums.length ? Math.max(...nums) : 0) + 1}`
}
