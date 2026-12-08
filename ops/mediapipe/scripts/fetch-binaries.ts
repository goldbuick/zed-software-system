/**
 * Download pinned yt-dlp + ffmpeg + deno binaries into vendor/<os>-<arch>/.
 * Not committed to git; run before electron build.
 */
import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream } from 'node:stream/web'

import { MQ_ROOT } from './lib/paths'

type PLATFORM_TARGET = {
  os: string
  arch: string
  key: string
}

type YTDLP_ASSET = {
  name: string
  urlname: string
}

const root = MQ_ROOT

const YTDLP_VERSION = '2026.12.06'
const DENO_VERSION = 'v2.9.8'
/** Stamp so upgrades replace old eugeneware 6.1.1 vendor bins. */
const FFMPEG_VENDOR_VERSION = '8.0'

function platformkey(
  os: string = process.platform,
  arch: string = process.arch,
): PLATFORM_TARGET {
  const normos =
    os === 'darwin' ? 'darwin' : os === 'win32' ? 'win32' : String(os)
  const normarch = arch === 'arm64' ? 'arm64' : 'x64'
  return { os: normos, arch: normarch, key: `${normos}-${normarch}` }
}

async function download(url: string, dest: string) {
  console.log(`download ${url}`)
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`download failed ${res.status}: ${url}`)
  }
  await pipeline(
    Readable.fromWeb(res.body as ReadableStream<Uint8Array>),
    createWriteStream(dest),
  )
}

function ytdlpasset(plat: PLATFORM_TARGET): YTDLP_ASSET {
  if (plat.os === 'darwin') {
    return { name: 'yt-dlp', urlname: 'yt-dlp_macos' }
  }
  if (plat.os === 'win32') {
    return { name: 'yt-dlp.exe', urlname: 'yt-dlp.exe' }
  }
  return { name: 'yt-dlp', urlname: 'yt-dlp' }
}

async function fetchytdlp(outdir: string, plat: PLATFORM_TARGET) {
  const { name, urlname } = ytdlpasset(plat)
  const dest = path.join(outdir, name)
  const url = `https://github.com/yt-dlp/yt-dlp/releases/download/${YTDLP_VERSION}/${urlname}`
  const archive = path.join(outdir, urlname)
  await download(url, archive)
  if (archive !== dest) {
    const { renameSync } = await import('node:fs')
    renameSync(archive, dest)
  }
  if (plat.os !== 'win32') {
    chmodSync(dest, 0o755)
  }
}

function denoasset(plat: PLATFORM_TARGET) {
  if (plat.os === 'darwin' && plat.arch === 'arm64') {
    return 'deno-aarch64-apple-darwin.zip'
  }
  if (plat.os === 'darwin' && plat.arch === 'x64') {
    return 'deno-x86_64-apple-darwin.zip'
  }
  if (plat.os === 'win32' && plat.arch === 'x64') {
    return 'deno-x86_64-pc-windows-msvc.zip'
  }
  throw new Error(`unsupported platform for deno: ${plat.os}-${plat.arch}`)
}

async function fetchdeno(outdir: string, plat: PLATFORM_TARGET) {
  const binname = plat.os === 'win32' ? 'deno.exe' : 'deno'
  const dest = path.join(outdir, binname)
  const asset = denoasset(plat)
  const url = `https://github.com/denoland/deno/releases/download/${DENO_VERSION}/${asset}`
  const archive = path.join(outdir, asset)
  await download(url, archive)
  if (plat.os === 'win32') {
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        `Expand-Archive -Force -Path '${archive.replace(/'/g, "''")}' -DestinationPath '${outdir.replace(/'/g, "''")}'`,
      ],
      { stdio: 'inherit' },
    )
  } else {
    execFileSync('unzip', ['-o', archive, '-d', outdir], { stdio: 'inherit' })
  }
  if (!existsSync(dest)) {
    throw new Error(`deno binary missing after extract: ${dest}`)
  }
  if (plat.os !== 'win32') {
    chmodSync(dest, 0o755)
  }
}

function ffmpegstamppath(outdir: string): string {
  return path.join(outdir, 'ffmpeg.version')
}

function ffmpegneedsfetch(outdir: string, binname: string): boolean {
  const dest = path.join(outdir, binname)
  const stamp = ffmpegstamppath(outdir)
  if (!existsSync(dest)) {
    return true
  }
  try {
    return String(readFileSync(stamp, 'utf8')).trim() !== FFMPEG_VENDOR_VERSION
  } catch {
    return true
  }
}

function writeffmpegstamp(outdir: string): void {
  writeFileSync(ffmpegstamppath(outdir), `${FFMPEG_VENDOR_VERSION}\n`, 'utf8')
}

async function unzipone(
  archive: string,
  outdir: string,
  member: string,
  destname: string,
  plat: PLATFORM_TARGET,
) {
  if (plat.os === 'win32') {
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        `Expand-Archive -Force -Path '${archive.replace(/'/g, "''")}' -DestinationPath '${outdir.replace(/'/g, "''")}'`,
      ],
      { stdio: 'inherit' },
    )
  } else {
    execFileSync('unzip', ['-o', '-j', archive, member, '-d', outdir], {
      stdio: 'inherit',
    })
  }
  const extracted = path.join(outdir, member)
  const dest = path.join(outdir, destname)
  if (extracted !== dest && existsSync(extracted)) {
    try {
      unlinkSync(dest)
    } catch {
      // ignore
    }
    renameSync(extracted, dest)
  }
  if (plat.os !== 'win32') {
    chmodSync(dest, 0o755)
  }
}

function copybrewffmpeg(outdir: string, plat: PLATFORM_TARGET): boolean {
  if (plat.os !== 'darwin') {
    return false
  }
  try {
    const prefix = execFileSync('brew', ['--prefix', 'ffmpeg'], {
      encoding: 'utf8',
    }).trim()
    const srcffmpeg = path.join(prefix, 'bin', 'ffmpeg')
    const srcprobe = path.join(prefix, 'bin', 'ffprobe')
    if (!existsSync(srcffmpeg) || !existsSync(srcprobe)) {
      return false
    }
    const ver = execFileSync(srcffmpeg, ['-version'], { encoding: 'utf8' })
    const major = Number((ver.match(/ffmpeg version (\d+)/) || [])[1] || 0)
    if (major < 8) {
      console.warn(`brew ffmpeg major ${major} < 8; skip brew copy`)
      return false
    }
    copyFileSync(srcffmpeg, path.join(outdir, 'ffmpeg'))
    copyFileSync(srcprobe, path.join(outdir, 'ffprobe'))
    chmodSync(path.join(outdir, 'ffmpeg'), 0o755)
    chmodSync(path.join(outdir, 'ffprobe'), 0o755)
    console.log(`copied brew ffmpeg ${major}.x -> ${outdir}`)
    return true
  } catch (err) {
    console.warn(
      `brew ffmpeg copy failed: ${err instanceof Error ? err.message : String(err)}`,
    )
    return false
  }
}

async function fetchffmpeg(outdir: string, plat: PLATFORM_TARGET) {
  const ffmpegname = plat.os === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
  if (!ffmpegneedsfetch(outdir, ffmpegname)) {
    return
  }

  if (plat.os === 'darwin' && plat.arch === 'arm64') {
    try {
      const archive = path.join(outdir, 'ffmpeg80arm.zip')
      await download('https://www.osxexperts.net/ffmpeg80arm.zip', archive)
      await unzipone(archive, outdir, 'ffmpeg', ffmpegname, plat)
    } catch (err) {
      console.warn(
        `osxexperts ffmpeg download failed: ${err instanceof Error ? err.message : String(err)}`,
      )
      if (!copybrewffmpeg(outdir, plat)) {
        throw err
      }
    }
  } else if (plat.os === 'darwin' && plat.arch === 'x64') {
    try {
      const archive = path.join(outdir, 'ffmpeg80intel.zip')
      await download('https://www.osxexperts.net/ffmpeg80intel.zip', archive)
      await unzipone(archive, outdir, 'ffmpeg', ffmpegname, plat)
    } catch {
      const archive = path.join(outdir, 'ffmpeg-8.0-evermeet.zip')
      await download('https://evermeet.cx/ffmpeg/ffmpeg-8.0.zip', archive)
      await unzipone(archive, outdir, 'ffmpeg', ffmpegname, plat)
    }
  } else if (plat.os === 'win32' && plat.arch === 'x64') {
    const archive = path.join(outdir, 'ffmpeg-n8.1-win64-gpl.zip')
    await download(
      'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-n8.1-latest-win64-gpl-8.1.zip',
      archive,
    )
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        [
          `Expand-Archive -Force -Path '${archive.replace(/'/g, "''")}' -DestinationPath '${outdir.replace(/'/g, "''")}\\ffmpeg-extract'`,
          `; $bin = Get-ChildItem -Path '${outdir.replace(/'/g, "''")}\\ffmpeg-extract' -Recurse -Filter ffmpeg.exe | Select-Object -First 1`,
          `; Copy-Item -Force $bin.FullName '${path.join(outdir, ffmpegname).replace(/'/g, "''")}'`,
        ].join(''),
      ],
      { stdio: 'inherit' },
    )
  } else {
    throw new Error(`unsupported os for ffmpeg fetch: ${plat.os}-${plat.arch}`)
  }
  writeffmpegstamp(outdir)
}

async function fetchffprobe(outdir: string, plat: PLATFORM_TARGET) {
  const probename = plat.os === 'win32' ? 'ffprobe.exe' : 'ffprobe'
  const stamp = ffmpegstamppath(outdir)
  const dest = path.join(outdir, probename)
  let stampok = false
  try {
    stampok =
      existsSync(dest) &&
      String(readFileSync(stamp, 'utf8')).trim() === FFMPEG_VENDOR_VERSION
  } catch {
    stampok = false
  }
  if (stampok) {
    return
  }

  if (plat.os === 'darwin' && plat.arch === 'arm64') {
    try {
      const archive = path.join(outdir, 'ffprobe80arm.zip')
      await download('https://www.osxexperts.net/ffprobe80arm.zip', archive)
      await unzipone(archive, outdir, 'ffprobe', probename, plat)
    } catch (err) {
      console.warn(
        `osxexperts ffprobe download failed: ${err instanceof Error ? err.message : String(err)}`,
      )
      if (!existsSync(dest) && !copybrewffmpeg(outdir, plat)) {
        throw err
      }
    }
  } else if (plat.os === 'darwin' && plat.arch === 'x64') {
    try {
      const archive = path.join(outdir, 'ffprobe80intel.zip')
      await download('https://www.osxexperts.net/ffprobe80intel.zip', archive)
      await unzipone(archive, outdir, 'ffprobe', probename, plat)
    } catch {
      const archive = path.join(outdir, 'ffprobe-8.0-evermeet.zip')
      await download('https://evermeet.cx/ffmpeg/ffprobe-8.0.zip', archive)
      await unzipone(archive, outdir, 'ffprobe', probename, plat)
    }
  } else if (plat.os === 'win32' && plat.arch === 'x64') {
    // BtbN win64 gpl zip already includes ffprobe next to ffmpeg after extract.
    const extracted = path.join(outdir, 'ffmpeg-extract')
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        [
          `$bin = Get-ChildItem -Path '${extracted.replace(/'/g, "''")}' -Recurse -Filter ffprobe.exe | Select-Object -First 1`,
          `; if ($bin) { Copy-Item -Force $bin.FullName '${path.join(outdir, probename).replace(/'/g, "''")}' }`,
        ].join(''),
      ],
      { stdio: 'inherit' },
    )
  } else {
    throw new Error(`unsupported os for ffprobe fetch: ${plat.os}-${plat.arch}`)
  }
  writeffmpegstamp(outdir)
}

function parsetargets(): PLATFORM_TARGET[] {
  const raw = process.env.MQ_FETCH_TARGETS
  if (raw) {
    return raw.split(',').map((part) => {
      const [os, arch] = part.trim().split('-')
      return platformkey(os, arch)
    })
  }
  if (process.platform === 'darwin') {
    return [platformkey('darwin', 'arm64'), platformkey('darwin', 'x64')]
  }
  if (process.platform === 'win32') {
    return [platformkey('win32', 'x64')]
  }
  return [platformkey()]
}

async function main() {
  const targets = parsetargets()
  for (const plat of targets) {
    const outdir = path.join(root, 'vendor', plat.key)
    mkdirSync(outdir, { recursive: true })
    console.log(`fetch binaries -> ${outdir}`)
    await fetchytdlp(outdir, plat)
    await fetchdeno(outdir, plat)
    await fetchffmpeg(outdir, plat)
    await fetchffprobe(outdir, plat)
  }
  console.log('fetch-binaries done')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
