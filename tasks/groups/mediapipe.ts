import { def, handler } from '../helpers'
import type { TaskDef } from '../types'

import { runclangformat } from './ops/native'

const MEDIAPIPE_DIR = 'ops/mediapipe'
const NATIVE_DIR = 'ops/mediapipe/native'

type NATIVE_PRESET = {
  name: string
  builddir: string
  // Visual Studio is multi-config; Ninja presets build Release in place.
  config: string
}

/** Headless media binary (vcpkg feature media); Windows preset includes it. */
function mediapreset(): NATIVE_PRESET {
  return process.platform === 'win32'
    ? { name: 'windows', builddir: 'build', config: 'Release' }
    : { name: 'peer', builddir: 'build-peer', config: '' }
}

/** Core-only build (store / fetch / egress helpers + goldens) for CI ctest. */
function corepreset(): NATIVE_PRESET {
  return process.platform === 'win32'
    ? mediapreset()
    : { name: 'default', builddir: 'build', config: '' }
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

function vcpkgenv(): NodeJS.ProcessEnv | undefined {
  // GitHub runner images export VCPKG_INSTALLATION_ROOT instead of VCPKG_ROOT.
  const vcpkgroot = String(
    process.env.VCPKG_ROOT || process.env.VCPKG_INSTALLATION_ROOT || '',
  ).trim()
  if (!vcpkgroot) {
    console.error(
      'mediapipe native: set VCPKG_ROOT to a bootstrapped vcpkg checkout (needs cmake 3.21+, ninja, pkg-config)',
    )
    return undefined
  }
  return { ...process.env, VCPKG_ROOT: vcpkgroot }
}

/** cmake preset configure + build. */
async function buildnative(
  ctx: { root: string },
  preset: NATIVE_PRESET,
): Promise<number> {
  const env = vcpkgenv()
  if (!env) {
    return 1
  }
  const configure = await runnative(
    ctx,
    'cmake',
    ['--preset', preset.name],
    env,
  )
  if (configure !== 0) {
    return configure
  }
  return runnative(ctx, 'cmake', ['--build', '--preset', preset.name], env)
}

/** CPack from the media build: NSIS on Windows, ZIP on macOS, into ops/mediapipe/dist. */
async function packnative(ctx: { root: string }): Promise<number> {
  const preset = mediapreset()
  const config = preset.config ? ['-C', preset.config] : []
  return runnative(
    ctx,
    'cpack',
    ['--config', `${preset.builddir}/CPackConfig.cmake`, ...config],
    process.env,
  )
}

function requirehost(platform: NodeJS.Platform, task: string) {
  if (process.platform !== platform) {
    throw new Error(`${task} must run on ${platform}`)
  }
}

export const MEDIAPIPE_TASKS: TaskDef[] = [
  def('mediapipe:build', {
    description:
      'Fetch host yt-dlp / ffmpeg / deno sidecars, then build the native media binary',
    tags: ['deploy'],
    run: handler(async (ctx) => {
      const path = await import('node:path')
      const { fetchmediapipebinaries } =
        await import('../lib/mediapipe/fetchbinaries')
      if (!process.env.MQ_FETCH_TARGETS) {
        const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
        process.env.MQ_FETCH_TARGETS = `${process.platform}-${arch}`
      }
      await fetchmediapipebinaries(path.join(ctx.root, MEDIAPIPE_DIR))
      return buildnative(ctx, mediapreset())
    }),
  }),
  def('mediapipe:build:desktop', {
    description:
      'Package the native mediapipe binary for the host OS (NSIS on Windows, ZIP on macOS)',
    tags: ['deploy'],
    deps: ['mediapipe:build'],
    run: handler(async (ctx) => packnative(ctx)),
  }),
  def('mediapipe:build:desktop:mac', {
    description: 'Package the native mediapipe binary as a macOS ZIP',
    tags: ['deploy'],
    deps: ['mediapipe:build'],
    run: handler(async (ctx) => {
      requirehost('darwin', 'mediapipe:build:desktop:mac')
      return packnative(ctx)
    }),
  }),
  def('mediapipe:build:desktop:win', {
    description:
      'Package the native mediapipe binary as a Windows NSIS installer',
    tags: ['deploy'],
    deps: ['mediapipe:build'],
    run: handler(async (ctx) => {
      requirehost('win32', 'mediapipe:build:desktop:win')
      return packnative(ctx)
    }),
  }),
  def('mediapipe:dev', {
    description:
      'Build the native media binary and run it headless against ops/mediapipe vendor sidecars',
    tags: ['dev'],
    run: handler(async (ctx) => {
      const path = await import('node:path')
      const preset = mediapreset()
      const built = await buildnative(ctx, preset)
      if (built !== 0) {
        return built
      }
      const exe = path.join(
        ctx.root,
        NATIVE_DIR,
        preset.builddir,
        preset.config,
        process.platform === 'win32' ? 'mediapipe.exe' : 'mediapipe',
      )
      const { spawnSync } = await import('node:child_process')
      const result = spawnSync(
        exe,
        [
          '--resources',
          path.join(ctx.root, MEDIAPIPE_DIR),
          '--font',
          path.join(ctx.root, NATIVE_DIR, 'fonts', 'IBMEGA8x14.ttf'),
          '--presets',
          path.join(ctx.root, NATIVE_DIR, 'presets'),
        ],
        { cwd: ctx.root, stdio: 'inherit', env: process.env },
      )
      if (result.error) {
        console.error(`${exe} failed: ${result.error.message}`)
        return 1
      }
      return result.status ?? 1
    }),
  }),
  def('ci:mediapipe:lint', {
    description: 'clang-format check on the native mediapipe sources',
    tags: ['ci'],
    run: handler((ctx) => runclangformat(ctx, 'check', 'mediapipe')),
  }),
  def('ci:mediapipe:lint:fix', {
    description: 'Apply clang-format to the native mediapipe sources',
    run: handler((ctx) => runclangformat(ctx, 'fix', 'mediapipe')),
  }),
  def('ci:mediapipe:test', {
    description: 'Build the native mediapipe core and run its ctest goldens',
    tags: ['ci'],
    run: handler(async (ctx) => {
      const preset = corepreset()
      const built = await buildnative(ctx, preset)
      if (built !== 0) {
        return built
      }
      return runnative(ctx, 'ctest', ['--preset', preset.name], process.env)
    }),
  }),
]
