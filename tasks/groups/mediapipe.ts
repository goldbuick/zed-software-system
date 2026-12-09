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

const NATIVE_DIR = 'ops/mediapipe/native'
const NATIVE_BUILD_DIR = `${NATIVE_DIR}/build`

function nativepreset(): string {
  return process.platform === 'win32' ? 'windows' : 'default'
}

async function runnative(
  ctx: { root: string },
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv,
): Promise<number> {
  const { spawnSync } = await import('node:child_process')
  const path = await import('node:path')
  const cwd = path.join(ctx.root, NATIVE_DIR)
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', env })
  if (result.error) {
    console.error(
      `${command} ${args.join(' ')} failed in ${cwd}: ${result.error.message}`,
    )
    return 1
  }
  return result.status ?? 1
}

/** cmake preset configure + build; Electron main spawns the result (--rpc). */
async function buildnative(ctx: { root: string }): Promise<number> {
  // GitHub runner images export VCPKG_INSTALLATION_ROOT instead of VCPKG_ROOT.
  const vcpkgroot = String(
    process.env.VCPKG_ROOT || process.env.VCPKG_INSTALLATION_ROOT || '',
  ).trim()
  if (!vcpkgroot) {
    console.error(
      'mediapipe native: set VCPKG_ROOT to a bootstrapped vcpkg checkout (needs cmake 3.21+, ninja, pkg-config)',
    )
    return 1
  }
  const env = { ...process.env, VCPKG_ROOT: vcpkgroot }
  const preset = nativepreset()
  const configure = await runnative(ctx, 'cmake', ['--preset', preset], env)
  if (configure !== 0) {
    return configure
  }
  return runnative(ctx, 'cmake', ['--build', '--preset', preset], env)
}

/** ctest for the native port; the build dir only exists after a cmake preset build. */
async function runnativectest(ctx: { root: string }): Promise<number> {
  const { existsSync } = await import('node:fs')
  const path = await import('node:path')
  const builddir = path.join(ctx.root, NATIVE_BUILD_DIR)
  if (!existsSync(path.join(builddir, 'CTestTestfile.cmake'))) {
    console.log(
      `mediapipe native: no cmake build at ${NATIVE_BUILD_DIR}; ctest not run`,
    )
    return 0
  }
  return runnative(ctx, 'ctest', ['--preset', nativepreset()], process.env)
}

async function buildnativethenyarn(
  ctx: { root: string },
  args: string[],
): Promise<number> {
  const native = await buildnative(ctx)
  if (native !== 0) {
    return native
  }
  return runyarn(ctx, args)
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
      'Build mediapipe desktop installers (native core + Electron) for current host OS',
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
      return buildnativethenyarn(ctx, [script])
    }),
  }),
  def('mediapipe:build:desktop:mac', {
    description: 'Build mediapipe macOS dmg (native core + Electron)',
    tags: ['deploy'],
    deps: ['mediapipe:build'],
    run: handler(async (ctx) => {
      return buildnativethenyarn(ctx, ['dist:mac'])
    }),
  }),
  def('mediapipe:build:desktop:win', {
    description:
      'Build mediapipe Windows nsis installer (native core + Electron)',
    tags: ['deploy'],
    deps: ['mediapipe:build'],
    run: handler(async (ctx) => {
      return buildnativethenyarn(ctx, ['dist:win'])
    }),
  }),
  def('mediapipe:dev', {
    description:
      'Build the native core, then run the mediapipe Electron helper headless',
    tags: ['dev'],
    deps: ['mediapipe:build'],
    run: handler(async (ctx) => {
      return buildnativethenyarn(ctx, ['start'])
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
    description:
      'Run mediapipe prep-cache unit checks + native ctest when built',
    tags: ['ci'],
    deps: ['mediapipe:build'],
    run: handler(async (ctx) => {
      const electron = await runyarn(ctx, ['test'])
      if (electron !== 0) {
        return electron
      }
      return runnativectest(ctx)
    }),
  }),
]
