// `sdd task brief <id>`: what `/sdd:implement` hands an implementer, built from the task and the
// documents it points to. Everything the brief needs is inlined so the implementer reads no SDD file;
// the judgement (which edge cases and rules apply) stays with the reader. Pure.
import { implementationSettings, rolesOf } from './capabilities.ts'
import type { Capabilities } from './capabilities.ts'
import { parseCommandTable } from './constitution.ts'
import { findSection, rulesOf, sections, tidy } from './markdown.ts'
import { fileList } from './glob.ts'
import { parseReviewDetail, parseSpec, parseTasks } from './parse.ts'
import { signatures } from './task-check.ts'
import { taskBlock, taskFields, taskIdOf } from './tasks-edit.ts'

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
  review?: string | null // review.md: a NOT READY one hands its blockers of this task to the brief
  role?: Role // default: code
  wave?: boolean // other tasks are implemented in the same working tree at the same time
}
export type Role = 'code' | 'tests'

const PLAN_SKIP = /^(open questions|risks)/i

// The rules that override the implementer's own instructions, by role and configuration.
function runRules(role: Role, hasTester: boolean, developerTests: string, wave: boolean): string[] {
  const out = [
    '- Do not commit, stash, switch branches or push: the session that handed you this task commits.',
    '- Never edit anything under `specs/`; uncommitted changes there are expected.',
  ]
  if (role === 'code' && hasTester) {
    out.push(developerTests === 'basic'
      ? '- Write the basic tests of what you build (the main path of each AC). A separate tester adds independent ones.'
      : '- Write no new tests: a separate tester writes them from the acceptance criteria. Only update existing tests that your change breaks.')
  }
  if (role === 'tests') {
    out.push("- Never change application code, not even to prove a point: report a defect as a failing test and leave it red.")
    if (developerTests === 'basic') out.push('- The developer wrote basic tests: add only the cases they miss.')
  }
  if (wave) {
    out.push(
      '- Other agents work in this working tree at the same time, on other files:',
      role === 'tests'
        ? "  - write only the test files of your task; if you need another file, do not edit it, report it under Not checked;"
        : "  - change only your task's files and the test files that belong to them; if you need another one, do not edit it, report it under Not done;",
      '  - run tests and linters on your own files only, never a formatter or fixer over the whole project;',
      '  - a failure in a file you did not change is reported, not fixed;',
      '  - no end-to-end run and no service on a fixed port.',
    )
    if (role === 'tests') out.push('  - to prove a guard, change a copy outside the project, never the file in place.')
  }
  return out
}

// The block an implementer ends its reply with; the session reads it, and hands it to the next role.
const REPORT: Record<Role, string[]> = {
  code: [
    'Status: done | partial | blocked',
    'Files: <changed, added, deleted>',
    'AC: <AC id → file:line that satisfies it>',
    'Checks: <command → result>',
    'Provides: <signatures, or none>',
    'Deviations: <where the work differs from the scope, plan sections or signatures above, and why; or none>',
    'For the tester: <what to try to break, or none>',
    'Not done: <or none>',
    'Follow-ups: <or none>',
  ],
  tests: [
    'Status: done | partial | blocked',
    'AC: <AC id → test file and test name>',
    'Commands: <command → result>',
    'Defects: <table: # | test | AC | expected | actual | command, or none>',
    'Not checked: <or none>',
  ],
}

// Test files by the usual conventions: unit, component and end-to-end. Stories are components' own.
const TEST_FILE = /\.(test|spec|e2e)\.[^/]+$|(^|\/)(tests?|__tests__|e2e)\/|(^|\/)test_[^/]*\.py$|_test\.(go|py)$/

// What a NOT READY review asks of one task: its blockers and the actions that name it.
function reviewItems(review: string | null | undefined, id: string, slug: string): string[] {
  if (!review) return []
  const d = parseReviewDetail(review)
  if (d.verdict !== 'NOT READY') return []
  const blockers = d.blockers.filter((x) => x.task === id).map((x) => `- ${x.text}${x.check ? ` (${x.check})` : ''}${x.evidence ? ` · evidence, open it first: ${x.evidence.map((e) => `\`specs/${slug}/${e}\``).join(', ')}` : ''}`)
  const names = new RegExp(`/sdd:implement\\s+(?:[A-Z]{2,8}-)?${id}\\b`)
  const actions = (findSection(review, 'Verdict', 2)?.body ?? '').split('\n').filter((l) => /^\s*[-*]\s/.test(l) && names.test(l))
  return [...blockers, ...(actions.length ? ['', 'Suggested in review.md (verify before relying on it):', ...actions.map((l) => l.trim())] : [])]
}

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
  const role = b.role ?? 'code'
  const roles = rolesOf(b.caps, project)
  const noTests = (fields.tests ?? '').trim() === 'none' // the task changes no behaviour
  const hasTester = roles.tests !== 'none' && !noTests
  if (role === 'tests' && !hasTester) return { ok: false, error: `${id} has no tester: no tests role for project "${project}", or the task says \`tests: none\`` }
  const settings = implementationSettings(b.caps)

  const out: string[] = ['## Rules of this run (they override your own instructions)', ...runRules(role, hasTester, settings.developerTests, b.wave === true), '']
  out.push(`# ${fullId}: ${title}`, '')
  out.push(`**Project:** ${project || '?'}${proj ? ` · \`${proj.path}\`${proj.stack ? ` · ${proj.stack}` : ''}${proj.repo ? ' · sibling repository: edit it there, on branch `' + b.specBranch + '`' : ''}` : ''}`)
  if (fields.scope) out.push('', '## Scope', fields.scope)
  if (fields.files) {
    // With a tester the code role does not write tests: its own files and the tester's are listed apart.
    const files = fileList(fields.files)
    const theirs = role === 'code' && hasTester && settings.developerTests !== 'basic' ? files.filter((f) => TEST_FILE.test(f)) : []
    const own = files.filter((f) => !theirs.includes(f))
    if (own.length) out.push('', `**Files:** ${theirs.length ? own.join(', ') : fields.files}`)
    if (theirs.length) out.push('', `**The tester's files** (only update an existing one your change breaks): ${theirs.join(', ')}`)
  }
  if (fields.notes) out.push('', fields.notes.startsWith('-') ? `**Notes:**\n${fields.notes}` : `**Notes:** ${fields.notes}`)
  const blockers = reviewItems(b.review, id, b.slug)
  if (blockers.length) out.push('', '## Review blockers to fix (review.md, NOT READY)', ...blockers)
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
    // A wave shares the tree and its ports: the session runs `e2e` after it.
    const cmds = ['test', 'coverage', 'typecheck', 'lint', ...(b.wave ? [] : ['e2e'])].filter((k) => row.commands[k]).map((k) => `- ${k}: \`${row.commands[k]}\``)
    out.push('', `## Checks (${row.project})`, ...(cmds.length ? cmds : ['- none recorded in constitution §2']))
  }
  if (rules.length) out.push('', '## WHAT NOT TO DO (constitution §5, keep those that apply)', ...rules.map((r) => `### ${r.title}\n${r.body}`))
  const done = role === 'tests'
    ? ['- Every listed AC has a test at the cheapest layer that proves it, and every test was run.', '- Each defect is a failing test and a row of the table; nothing is skipped or weakened to pass.']
    : [
        `- Every listed AC is met${hasTester || noTests ? '' : ' and has a test'}; the checks pass.`,
        ...(me?.provides?.length ? ['- What this task provides keeps the signatures listed above.'] : []),
      ]
  out.push('', '## Done means', ...done, '', '## Report', 'End your reply with exactly this block:', '', '```', ...REPORT[role], '```')
  return { ok: true, text: out.join('\n'), data: { id, fullId, title, project, path: proj?.path ?? null, repo: proj?.repo ?? false, role, agent: roles[role], tester: hasTester, acceptance: acIds, uses: me?.uses ?? [], provides: me?.provides ?? [], plan: plan.map((p) => p.title), rules: rules.map((r) => r.title) } }
}
