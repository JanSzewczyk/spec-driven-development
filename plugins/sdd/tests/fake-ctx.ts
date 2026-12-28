// An in-memory repository for the CLI commands: files by path, the branch, and scripted git/gh
// output keyed by the command line (`git merge-base HEAD main`). Not a test file itself.
import type { Ctx, RunResult } from '../cli/command.ts'
import { featureOf, featureOfBranch, featurePath } from '../core/features.ts'
import type { FeatureFiles } from '../core/features.ts'

export type Runs = Record<string, Partial<RunResult> | ((argv: string[]) => Partial<RunResult>)>

export function fakeCtx(files: Record<string, string>, branch = 'feat/user-login', runs: Runs = {}, opts: { calls?: string[]; home?: string } = {}): Ctx {
  const calls = opts.calls ?? []
  const ctx: Ctx = {
    root: '/repo',
    pluginRoot: '/plugin',
    changed: [],
    read: (rel) => files[rel] ?? null,
    write(rel, text) {
      files[rel] = text
      if (!ctx.changed.includes(rel)) ctx.changed.push(rel)
    },
    exists: (rel) => rel in files || Object.keys(files).some((f) => f.startsWith(rel.replace(/\/$/, '') + '/')),
    mkdir: () => {},
    copy(from, rel) {
      if (!(from in files)) return false
      ctx.write(rel, files[from])
      return true
    },
    readAbs: (path) => files[path] ?? null,
    list(dir) {
      const prefix = dir.replace(/\/$/, '') + '/'
      const names = new Map<string, boolean>()
      for (const f of Object.keys(files)) {
        if (!f.startsWith(prefix)) continue
        const rest = f.slice(prefix.length)
        const name = rest.split('/')[0]
        names.set(name, (names.get(name) ?? false) || rest.includes('/'))
      }
      return [...names].map(([name, isDir]) => ({ name, dir: isDir }))
    },
    home: () => opts.home ?? '/home',
    branch: () => branch,
    capabilities: () => ({ yml: files['specs/capabilities.yml'] ?? null, md: files['specs/capabilities.yml'] === undefined ? (files['specs/capabilities.md'] ?? null) : null }),
    features: () =>
      ctx
        .list('specs')
        .filter((e) => e.dir)
        .map((e) => featureOf(e.name, (doc) => files[featurePath(e.name, doc)] ?? null))
        .filter((f): f is FeatureFiles => f !== null),
    feature: () => featureOfBranch(ctx.features(), branch),
    run(argv, cwd) {
      const key = (cwd ? `[${cwd}] ` : '') + argv.join(' ')
      calls.push(key)
      const r = runs[key] ?? runs[argv.join(' ')]
      if (r === undefined) return { exitCode: 1, stdout: '', stderr: `not scripted: ${key}` }
      const v = typeof r === 'function' ? r(argv) : r
      return { exitCode: v.exitCode ?? 0, stdout: v.stdout ?? '', stderr: v.stderr ?? '' }
    },
    io: () => ({
      read: async (p) => files[p] ?? null,
      exists: async (p) => ctx.exists(p),
      list: async (p) => ctx.list(p),
      run: async (argv) => {
        const r = ctx.run(argv)
        return r && { exitCode: r.exitCode, stdout: r.stdout }
      },
    }),
  }
  return ctx
}
