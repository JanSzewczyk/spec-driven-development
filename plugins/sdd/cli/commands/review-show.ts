// `sdd review show`: the verdict, blockers and accepted items of review.md, and on READY what to publish.
import { generatedPaths, loadCapabilities } from '../../core/capabilities.ts'
import { evidenceRoot } from '../../core/evidence.ts'
import { fileList, matchesAny } from '../../core/glob.ts'
import { parseEpicId, parseReviewDetail, parseTasks } from '../../core/parse.ts'
import { publishPlan, renderReview } from '../../core/review.ts'
import { defaultBranch, featureFor, fail, git, isResult, stackParent } from '../command.ts'
import type { Command } from '../command.ts'

export const command: Command = {
  group: 'review',
  action: 'show',
  summary: 'review.md as the skills read it: verdict, tests, violated rules, failed audits, blockers, accepted, follow-ups; READY adds the files to stage, commit and PR titles and the PR body',
  usage: '[--feature <slug>]',
  readOnly: true,
  run(ctx, _args, flags) {
    const feature = featureFor(ctx, flags)
    if (isResult(feature)) return feature
    if (!feature.review) return fail(2, `specs/${feature.slug}/review.md is missing. Run \`/sdd:review\` first.`)
    const detail = parseReviewDetail(feature.review)
    let publish = null
    if (detail.verdict === 'READY' && feature.spec) {
      const st = git(ctx, ['git', 'status', '--porcelain', '--untracked-files=all'])
      if (!st.ok) return fail(2, st.error)
      const c = ctx.capabilities()
      const caps = loadCapabilities(c.yml, c.md)
      const gen = caps ? generatedPaths(caps) : []
      // Task files left uncommitted: changed tracked files inside some task's `files:`, not generated.
      // Any other change is the user's and goes to `other`.
      const taskGlobs = feature.tasks ? parseTasks(feature.tasks).flatMap((t) => fileList(t.files)) : []
      const changed = st.out
        .split('\n')
        .filter((l) => /^( M|M |MM|A |AM| D|D )/.test(l))
        .map((l) => l.slice(3))
        .filter((p) => !p.startsWith('specs/') && !matchesAny(p, gen) && matchesAny(p, taskGlobs))
      publish = publishPlan({ slug: feature.slug, epic: feature.tasks ? parseEpicId(feature.tasks) : '', spec: feature.spec, plan: feature.plan, porcelain: st.out, changedByTasks: changed, detail, evidence: ctx.exists(evidenceRoot(feature.slug)) ? evidenceRoot(feature.slug) : null, prBase: stackParent(ctx, ctx.branch(), defaultBranch(ctx))?.name })
    }
    return { ok: true, data: { ...detail, publish }, text: renderReview(detail, publish) }
  },
}
