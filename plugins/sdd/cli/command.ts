// The contract every SDD CLI command implements, and the helpers they share. Pure (no node: imports),
// so command files load in `claude plugin test`; context.ts gives them the real files at run time.
import { parseSpec } from '../core/parse.ts'
import type { FeatureFiles } from '../core/features.ts'
import type { Io } from '../core/io.ts'

export type Flags = Record<string, string | true>
// code 1: wrong usage; code 2: the files or a rule refuse it (the message says what to do).
// `text`: the Markdown a model reads (printed unless --json); `data` is the JSON form.
export type Result = { ok: true; data: Record<string, unknown>; text?: string } | { ok: false; code: 1 | 2; error: string; data?: Record<string, unknown> }
export type RunResult = { exitCode: number; stdout: string; stderr: string }

// What a command may touch: files relative to the repository root, read once on demand.
export interface Ctx {
  readonly root: string
  readonly pluginRoot: string // the sdd plugin directory: templates, plugin.json
  readonly changed: string[] // files written by this run, reported as `changed`
  read(rel: string): string | null
  write(rel: string, text: string): void
  exists(rel: string): boolean
  readAbs(path: string): string | null // a file outside the repository (installed plugins, templates)
  list(abs: string): { name: string; dir: boolean }[] // [] when the directory is absent
  home(): string
  branch(): string
  capabilities(): { yml: string | null; md: string | null }
  features(): FeatureFiles[]
  feature(): FeatureFiles | null // the feature whose spec.md `**Branch:**` is the current branch
  run(argv: string[], cwd?: string): RunResult | null // null: could not start; cwd relative to root or absolute
  io(): Io // the same files and processes for the async core readers (gather)
}

export type Command = {
  group: string
  action: string
  summary: string // one line for `sdd help`
  usage: string // arguments and flags, e.g. `<id> <status> [--branch <name>]`
  readOnly: boolean
  run(ctx: Ctx, args: string[], flags: Flags): Result | Promise<Result>
}

export const fail = (code: 1 | 2, error: string, data?: Record<string, unknown>): Result => ({ ok: false, code, error, ...(data ? { data } : {}) })

export const noFeature = (ctx: Ctx): Result =>
  fail(2, `No specs/*/spec.md has **Branch:** ${ctx.branch() || '(no branch)'}.`, {
    features: ctx.features().filter((f) => f.spec !== null).map((f) => ({ slug: f.slug, branch: parseSpec(f.spec!).branch })),
  })

// The feature a command works on: `--feature <slug>`, else the one whose `**Branch:**` is the current branch.
export function featureFor(ctx: Ctx, flags: Flags): FeatureFiles | Result {
  if (typeof flags.feature === 'string') {
    const slug = flags.feature.replace(/^specs\//, '').replace(/\/.*$/, '')
    return ctx.features().find((f) => f.slug === slug) ?? fail(2, `"${flags.feature}" is not a feature under specs/.`)
  }
  return ctx.feature() ?? noFeature(ctx)
}
export const isResult = (v: unknown): v is Result => typeof v === 'object' && v !== null && 'ok' in v

// `version` of the sdd plugin.json; null when unreadable.
export function pluginVersion(ctx: Ctx): string | null {
  try {
    return JSON.parse(ctx.readAbs(ctx.pluginRoot + '/.claude-plugin/plugin.json') ?? '').version ?? null
  } catch {
    return null
  }
}

// The output of a git or gh call, or the error that says why it failed.
export function git(ctx: Ctx, argv: string[], cwd?: string): { ok: true; out: string } | { ok: false; error: string } {
  const r = ctx.run(argv, cwd)
  if (r === null) return { ok: false, error: `${argv[0]} could not start` }
  if (r.exitCode !== 0) return { ok: false, error: `${argv.join(' ')}: ${(r.stderr || r.stdout).trim() || 'exit ' + r.exitCode}` }
  return { ok: true, out: r.stdout }
}
