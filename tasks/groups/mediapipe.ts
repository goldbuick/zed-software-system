import { def, handler } from '../helpers'
import type { TaskDef } from '../types'

const MEDIAPIPE_DIR = 'ops/mediapipe'

async function runyarn(ctx: { root: string }, args: string[]): Promise<number> {
  const { spawnSync } = await import('node:child_process')
  const path = await import('node:path')
  const cwd = path.join(ctx.root, MEDIAPIPE_DIR)
  const result = spawnSync('yarn', args, {
    cwd,
    stdio: 'inherit',
    env: process.env,
    shell: process.platform === 'win32',
  })
  if (result.error) {
    console.error(
      `yarn ${args.join(' ')} failed in ${cwd}: ${result.error.message}`,
    )
    return 1
  }
  return result.status ?? 1
}

export const MEDIAPIPE_TASKS: TaskDef[] = [
  def('mediapipe:build', {
    description: 'Install mediapipe Electron helper deps',
    tags: ['deploy'],
    run: handler(async (ctx) => {
      return runyarn(ctx, ['install'])
    }),
  }),
  def('mediapipe:build:desktop', {
    description:
      'Build mediapipe desktop installers (Electron) for current host OS',
    tags: ['deploy'],
    deps: ['mediapipe:build'],
    run: handler(async (ctx) => {
      const script =
        process.platform === 'darwin'
          ? 'dist:mac'
          : process.platform === 'win32'
            ? 'dist:win'
            : ''
      if (!script) {
        throw new Error(
          'mediapipe:build:desktop supports macOS and Windows hosts only',
        )
      }
      return runyarn(ctx, [script])
    }),
  }),
  def('mediapipe:build:desktop:mac', {
    description: 'Build mediapipe macOS dmg (Electron)',
    tags: ['deploy'],
    deps: ['mediapipe:build'],
    run: handler(async (ctx) => {
      return runyarn(ctx, ['dist:mac'])
    }),
  }),
  def('mediapipe:build:desktop:win', {
    description: 'Build mediapipe Windows nsis installer (Electron)',
    tags: ['deploy'],
    deps: ['mediapipe:build'],
    run: handler(async (ctx) => {
      return runyarn(ctx, ['dist:win'])
    }),
  }),
  def('mediapipe:dev', {
    description: 'Run mediapipe Electron helper in headless dev mode',
    tags: ['dev'],
    deps: ['mediapipe:build'],
    run: handler(async (ctx) => {
      return runyarn(ctx, ['start'])
    }),
  }),
  def('mediapipe:lint', {
    description: 'ESLint + typecheck mediapipe Electron helper',
    tags: ['ci'],
    deps: ['mediapipe:build'],
    run: handler(async (ctx) => {
      const lint = await runyarn(ctx, ['lint'])
      if (lint !== 0) {
        return lint
      }
      return runyarn(ctx, ['typecheck'])
    }),
  }),
  def('mediapipe:test', {
    description: 'Run mediapipe prep-cache unit checks',
    tags: ['ci'],
    deps: ['mediapipe:build'],
    run: handler(async (ctx) => {
      return runyarn(ctx, ['test'])
    }),
  }),
]
