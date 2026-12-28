// The Ctx of a real run (see command.ts): the repository the CLI runs in, node:fs relative to its
// root, git for the branch. The rules live in ../core (shared with the mod).
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { featureOf, featureOfBranch, featurePath } from '../core/features.ts'
import type { FeatureFiles } from '../core/features.ts'
import { CAPABILITIES_PATH, LEGACY_CAPABILITIES_PATH } from '../core/formats.ts'
import type { Io } from '../core/io.ts'
import type { Ctx, RunResult } from './command.ts'

const readOrNull = (path: string): string | null => {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return null
  }
}

export class Context implements Ctx {
  readonly root: string
  readonly pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  readonly changed: string[] = []
  private cache = new Map<string, unknown>()

  constructor(cwd: string) {
    const top = this.run(['git', 'rev-parse', '--show-toplevel'], cwd)
    this.root = top && top.exitCode === 0 && top.stdout.trim() ? top.stdout.trim() : cwd
  }

  run(argv: string[], cwd?: string): RunResult | null {
    const r = spawnSync(argv[0], argv.slice(1), { cwd: resolve(this.root ?? process.cwd(), cwd ?? '.'), encoding: 'utf8' })
    return r.error ? null : { exitCode: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' }
  }

  read(rel: string): string | null {
    return readOrNull(resolve(this.root, rel))
  }

  write(rel: string, text: string): void {
    if (this.read(rel) === text) return
    const path = resolve(this.root, rel)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, text)
    if (!this.changed.includes(rel)) this.changed.push(rel)
  }

  exists(rel: string): boolean {
    return existsSync(resolve(this.root, rel))
  }

  mkdir(rel: string): void {
    mkdirSync(resolve(this.root, rel), { recursive: true })
  }

  copy(from: string, rel: string): boolean {
    try {
      this.mkdir(dirname(rel))
      copyFileSync(from, resolve(this.root, rel))
    } catch {
      return false
    }
    if (!this.changed.includes(rel)) this.changed.push(rel)
    return true
  }

  readAbs(path: string): string | null {
    return readOrNull(resolve(this.root, path))
  }

  list(path: string): { name: string; dir: boolean }[] {
    try {
      return readdirSync(resolve(this.root, path), { withFileTypes: true }).map((e) => ({ name: e.name, dir: e.isDirectory() }))
    } catch {
      return []
    }
  }

  home(): string {
    return homedir()
  }

  private once<T>(key: string, load: () => T): T {
    if (!this.cache.has(key)) this.cache.set(key, load())
    return this.cache.get(key) as T
  }

  branch(): string {
    return this.once('branch', () => this.run(['git', 'branch', '--show-current'])?.stdout.trim() ?? '')
  }

  capabilities(): { yml: string | null; md: string | null } {
    return this.once('caps', () => {
      const yml = this.read(CAPABILITIES_PATH)
      return { yml, md: yml === null ? this.read(LEGACY_CAPABILITIES_PATH) : null }
    })
  }

  features(): FeatureFiles[] {
    return this.once('features', () =>
      this.list('specs')
        .filter((e) => e.dir)
        .map((e) => featureOf(e.name, (doc) => this.read(featurePath(e.name, doc))))
        .filter((f): f is FeatureFiles => f !== null),
    )
  }

  feature(): FeatureFiles | null {
    return featureOfBranch(this.features(), this.branch())
  }

  io(): Io {
    return {
      read: async (p) => this.readAbs(p),
      exists: async (p) => this.exists(p),
      list: async (p) => this.list(p),
      run: async (argv) => {
        const r = this.run(argv)
        return r && { exitCode: r.exitCode, stdout: r.stdout }
      },
    }
  }
}
