// `sdd task brief <id>`: what `/sdd:implement` hands an implementer, built from the task and the
// documents it points to. Everything the brief needs is inlined so the implementer reads no SDD file;
// the judgement (which edge cases and rules apply) stays with the reader. Pure.
import type { Capabilities } from './capabilities.ts'
import { parseCommandTable } from './constitution.ts'
import { findSection, rulesOf, sections, tidy } from './markdown.ts'
import { parseSpec, parseTasks } from './parse.ts'
import { signatures } from './task-check.ts'
import { taskBlock, taskFields, taskIdOf } from './tasks-edit.ts'
import { taskBranch } from './formats.ts'

export type BriefInput = {
  id: string
  slug: string
  epic: string
  specBranch: string
  spec: string
  plan: string | null
  tasks: string
  constitution: string | null
  caps: Capabilities | null
  worktree: { merge: string } | null // --worktree: the task runs on its own branch
}

const PLAN_SKIP = /^(open questions|risks)/i

// The plan sections a task names in `plan:` (`Contracts, File-by-file change list › api`), plus Testing.
function planParts(plan: string, refs: string): { title: string; body: string }[] {
  const all = sections(plan).filter((s) => s.level >= 2)
  const wanted = refs.split(/[,;]/).map((r) => r.split(/[›>/]/).map((x) => x.trim().toLowerCase()).filter(Boolean)).filter((r) => r.length > 0)
  const out: { title: string; body: string }[] = []
  const add = (title: string, body: string) => {
    if (body && !out.some((o) => o.title === title)) out.push({ title, body })
  }
  for (const ref of wanted) {
    const top = all.find((s) => s.level === 2 && s.title.toLowerCase().includes(ref[0]))
    const any = top ?? all.find((s) => s.title.toLowerCase().includes(ref[0]))
    if (!any) continue
    if (ref[1]) {
      const sub = sections(any.body).find((s) => s.title.toLowerCase().includes(ref[1]))
      if (sub) {
        add(`${any.title} › ${sub.title}`, tidy(sub.body))
        continue
      }
    }
    if (!PLAN_SKIP.test(any.title)) add(any.title, tidy(any.body))
  }
  const testing = findSection(plan, 'Testing', 2)
  if (testing) add(testing.title, tidy(testing.body))
  return out
}

export function buildBrief(b: BriefInput): { ok: true; text: string; data: Record<string, unknown> } | { ok: false; error: string } {
  const id = taskIdOf(b.id)
  if (!id) return { ok: false, error: `"${b.id}" is not a task id (T<n> or <EPIC>-T<n>)` }
  const block = taskBlock(b.tasks, id)
  if (!block) return { ok: false, error: `task ${id} is not in specs/${b.slug}/tasks.md` }
  const fields = taskFields(block)
  const title = block[0].replace(/^###\s+T\d+\s*[:\-–·]\s*/i, '').trim()
  const fullId = `${b.epic}-${id}`
  const project = (fields.project ?? '').trim()
  const proj = b.caps?.projects.find((p) => p.name === project)
  const acIds = (fields.acceptance ?? '').replace(/[[\]]/g, '').split(',').map((s) => s.trim()).filter(Boolean)
  const criteria = parseSpec(b.spec).criteria ?? []
  const summary = tidy(findSection(b.spec, 'Summary', 2)?.body ?? '')
  const edges = tidy(findSection(b.spec, 'Edge cases', 2)?.body ?? '')
  const nonGoals = tidy(findSection(b.spec, 'Non-goals', 2)?.body ?? '')
  const rows = b.constitution ? (parseCommandTable(b.constitution) ?? []) : []
  const row = rows.find((r) => r.project === project) ?? (rows.length === 1 ? rows[0] : undefined)
  const rules = b.constitution ? rulesOf(b.constitution) : []
  const plan = b.plan && fields.plan ? planParts(b.plan, fields.plan) : b.plan ? planParts(b.plan, '') : []
  const branch = taskBranch(b.specBranch, b.epic, id)

  const out: string[] = []
  if (b.worktree) {
    out.push(
      '## Before anything',
      `- \`HEAD\` is not \`${branch}\` → \`git switch -C ${branch} ${b.specBranch}\`; \`specs/${b.slug}/\` must exist.`,
      `- Work only on \`${branch}\`. It must contain the SDD branch: \`git merge-base --is-ancestor ${b.specBranch} HEAD\`; otherwise stop and report the wrong base.`,
      `- Every commit carries the trailer \`Task: ${fullId}\`.`,
      b.worktree.merge === 'pr'
        ? `- When done: push and open a PR into \`${b.specBranch}\` titled \`${fullId}: ${title}\` (\`actions.pr\`, else \`gh pr create --base ${b.specBranch}\`); return its URL. Pass \`${b.specBranch}\` as the base to \`actions.branch\` / \`actions.pr\` too.`
        : '- Do not push.',
      '',
    )
  }
  out.push(`# ${fullId}: ${title}`, '')
  out.push(`**Project:** ${project || '?'}${proj ? ` · \`${proj.path}\`${proj.stack ? ` · ${proj.stack}` : ''}${proj.repo ? ' · sibling repository: edit it there, on branch `' + b.specBranch + '`' : ''}` : ''}`)
  if (fields.scope) out.push('', '## Scope', fields.scope)
  if (fields.files) out.push('', `**Files:** ${fields.files}`)
  if (fields.notes) out.push('', `**Notes:** ${fields.notes}`)
  const all = parseTasks(b.tasks)
  const me = all.find((t) => t.id === id)
  if (me?.uses?.length) {
    out.push('', '## Uses (from earlier tasks, these exact signatures)')
    for (const item of me.uses) {
      const sig = signatures([item])
      const from = all.find((o) => o.id !== id && signatures(o.provides).some((x) => sig.includes(x)))
      out.push(`- ${item}${from ? ` — provided by ${b.epic}-${from.id}` : ''}`)
    }
  }
  if (me?.provides?.length) out.push('', '## Provides (later tasks rely on these exact signatures)', ...me.provides.map((p) => `- ${p}`))
  out.push('', '## Acceptance criteria')
  for (const a of acIds) {
    const c = criteria.find((x) => x.id === a)
    out.push(`- ${a}: ${c ? c.text : '(not in spec.md)'}`)
  }
  if (summary) out.push('', '## Feature summary', summary)
  if (edges) out.push('', '## Edge cases (keep those this task touches)', edges)
  if (nonGoals) out.push('', '## Non-goals', nonGoals)
  for (const p of plan) out.push('', `## Plan: ${p.title}`, p.body)
  if (row) {
    const cmds = ['test', 'coverage', 'typecheck', 'lint'].filter((k) => row.commands[k]).map((k) => `- ${k}: \`${row.commands[k]}\``)
    out.push('', `## Checks (${row.project})`, ...(cmds.length ? cmds : ['- none recorded in constitution §2']))
  }
  if (rules.length) out.push('', '## WHAT NOT TO DO (constitution §5, keep those that apply)', ...rules.map((r) => `### ${r.title}\n${r.body}`))
  out.push(
    '',
    '## Done means',
    `- Every listed AC is met and has a test; the checks pass; only the task's files changed.`,
    ...(me?.provides?.length ? ['- What this task provides keeps the signatures listed above.'] : []),
    '- Return the changed files, the test result and any unmet AC.',
    '- Never edit anything under `specs/`.',
  )
  return { ok: true, text: out.join('\n'), data: { id, fullId, title, project, path: proj?.path ?? null, repo: proj?.repo ?? false, branch: b.worktree ? branch : null, acceptance: acIds, uses: me?.uses ?? [], provides: me?.provides ?? [], plan: plan.map((p) => p.title), rules: rules.map((r) => r.title) } }
}
