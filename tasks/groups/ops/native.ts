import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'

import { def, handler } from '../../helpers'
import type { TaskContext, TaskDef } from '../../types'

const DAISY_DIR = 'zss/feature/synth/backend/native/zss'
const DAISY_WRAPPER = 'zss/feature/synth/backend/native/zss_daisy_synth.cpp'
const MEDIAPIPE_NATIVE_DIR = 'ops/mediapipe/native'
const MEDIAPIPE_NATIVE_SKIP = new Set([
  'build',
  'build-peer',
  'vcpkg_installed',
])
const IGNORE_FILE = '.clang-format-ignore'

function loadignore(root: string): string[] {
  const ignorepath = path.join(root, IGNORE_FILE)
  if (!existsSync(ignorepath)) {
    return []
  }
  const patterns: string[] = []
  for (const line of readFileSync(ignorepath, 'utf8').split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) {
      continue
    }
    patterns.push(trimmed)
  }
  return patterns
}

function matchesignore(
  root: string,
  filepath: string,
  patterns: string[],
): boolean {
  const relpath = filepath.startsWith(`${root}/`)
    ? filepath.slice(root.length + 1)
    : filepath
  for (const pattern of patterns) {
    const segment = pattern.replace(/^\*\*\//, '').split('/')[0]
    if (relpath.includes(`/${segment}/`)) {
      return true
    }
  }
  return false
}

function walkcppdir(dir: string, files: string[], skip?: Set<string>) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry)
    if (statSync(full).isDirectory()) {
      if (!skip?.has(entry)) {
        walkcppdir(full, files, skip)
      }
      continue
    }
    if (/\.(cpp|h|hpp|cc)$/.test(entry)) {
      files.push(full)
    }
  }
}

type CLANG_FORMAT_SCOPE = 'daisy' | 'native' | 'mediapipe'

const CLANG_FORMAT_FIX_TASK: Record<CLANG_FORMAT_SCOPE, string> = {
  daisy: 'ops:daisy:lint:fix',
  native: 'ops:native:lint:fix',
  mediapipe: 'mediapipe:lint:fix',
}

function collectcppfiles(root: string, scope: CLANG_FORMAT_SCOPE): string[] {
  const files: string[] = []
  if (scope === 'daisy' || scope === 'native') {
    const daisydir = path.join(root, DAISY_DIR)
    if (existsSync(daisydir)) {
      walkcppdir(daisydir, files)
    }
    const wrapper = path.join(root, DAISY_WRAPPER)
    if (existsSync(wrapper)) {
      files.push(wrapper)
    }
  }
  if (scope === 'mediapipe') {
    const mediapipedir = path.join(root, MEDIAPIPE_NATIVE_DIR)
    if (existsSync(mediapipedir)) {
      walkcppdir(mediapipedir, files, MEDIAPIPE_NATIVE_SKIP)
    }
  }
  return [...new Set(files)].sort()
}

const CLANG_FORMAT_MAJOR = 18

/** CI installs this package. Unversioned Homebrew llvm is often newer. */
const CLANG_FORMAT_CANDIDATES = [
  'clang-format-18',
  '/opt/homebrew/opt/llvm@18/bin/clang-format',
  '/usr/local/opt/llvm@18/bin/clang-format',
  'clang-format',
]

function locateclangformat(candidate: string): string | null {
  if (candidate.includes('/')) {
    return existsSync(candidate) ? candidate : null
  }
  const which = spawnSync('sh', ['-c', 'command -v "$1"', 'sh', candidate], {
    encoding: 'utf8',
  })
  if (which.status !== 0) {
    return null
  }
  const found = which.stdout.trim()
  return found.length > 0 ? found : null
}

function readclangformatversion(
  binary: string,
): { major: number; text: string } | null {
  const result = spawnSync(binary, ['--version'], { encoding: 'utf8' })
  if (result.status !== 0) {
    return null
  }
  const text = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim()
  const match = /(\d+)\.\d+\.\d+/.exec(text)
  if (!match) {
    return null
  }
  return { major: Number(match[1]), text }
}

function clangformatinstallhint() {
  console.error(
    `CI uses clang-format ${CLANG_FORMAT_MAJOR}. A newer clang-format will not match.`,
  )
  console.error(
    'macOS: brew install llvm@18, then CLANG_FORMAT="$(brew --prefix llvm@18)/bin/clang-format"',
  )
  console.error('Debian/Ubuntu: apt install clang-format-18')
}

function resolveclangformat(envclangformat: string | undefined): string | null {
  if (envclangformat) {
    const binary = locateclangformat(envclangformat)
    if (!binary) {
      console.error(`CLANG_FORMAT not found: ${envclangformat}`)
      clangformatinstallhint()
      return null
    }
    const version = readclangformatversion(binary)
    if (!version || version.major !== CLANG_FORMAT_MAJOR) {
      console.error(
        `CLANG_FORMAT is ${version?.text ?? 'an unknown clang-format'} (${binary})`,
      )
      clangformatinstallhint()
      return null
    }
    console.log(`using ${version.text} (${binary})`)
    return binary
  }

  for (const candidate of CLANG_FORMAT_CANDIDATES) {
    const binary = locateclangformat(candidate)
    if (!binary) {
      continue
    }
    const version = readclangformatversion(binary)
    if (version && version.major === CLANG_FORMAT_MAJOR) {
      console.log(`using ${version.text} (${binary})`)
      return binary
    }
  }

  console.error(`clang-format ${CLANG_FORMAT_MAJOR} not found`)
  clangformatinstallhint()
  return null
}

export function runclangformat(
  ctx: TaskContext,
  mode: 'check' | 'fix',
  scope: CLANG_FORMAT_SCOPE,
): number {
  const clangformat = resolveclangformat(ctx.env.CLANG_FORMAT)
  if (!clangformat) {
    return 2
  }

  const patterns = loadignore(ctx.root)
  const files = collectcppfiles(ctx.root, scope).filter(
    (file) => !matchesignore(ctx.root, file, patterns),
  )

  if (files.length === 0) {
    console.error(`no C++ files found for scope: ${scope}`)
    return 2
  }

  let failed = 0
  for (const file of files) {
    if (mode === 'check') {
      const result = spawnSync(clangformat, ['--dry-run', '--Werror', file], {
        stdio: 'pipe',
      })
      if (result.status !== 0) {
        console.error(`clang-format check failed: ${file}`)
        failed = 1
      }
    } else {
      const result = spawnSync(clangformat, ['-i', file], { stdio: 'inherit' })
      if (result.status !== 0) {
        failed = 1
      }
    }
  }

  if (failed !== 0) {
    console.error(
      `run 'yarn task run ${CLANG_FORMAT_FIX_TASK[scope]}' to apply formatting`,
    )
    return 1
  }

  console.log(`clang-format ${mode} ok (${files.length} files, scope=${scope})`)
  return 0
}

export const OPS_NATIVE_TASKS: TaskDef[] = [
  def('ops:native:lint', {
    description: 'clang-format check on synth native C++',
    tags: ['ci'],
    run: handler((ctx) => runclangformat(ctx, 'check', 'native')),
  }),
  def('ops:native:lint:fix', {
    description: 'Apply clang-format to synth native C++',
    run: handler((ctx) => runclangformat(ctx, 'fix', 'native')),
  }),
]
