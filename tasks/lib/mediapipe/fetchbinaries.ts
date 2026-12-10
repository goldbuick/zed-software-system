/**
 * Download pinned yt-dlp + ffmpeg + deno binaries into vendor/<os>-<arch>/.
 * Not committed to git; packaged into bin/ by the native install rules.
 * FFmpeg: static zips only (no Homebrew, no version stamp sidecar).
 */
import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  renameSync,
  rmSync,
  unlinkSync,
} from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream } from 'node:stream/web'

type PLATFORM_TARGET = {
  os: string
  arch: string
  key: string
}

type YTDLP_ASSET = {
  name: string
  urlname: string
}

const YTDLP_VERSION = '2026.12.06'
const DENO_VERSION = 'v2.9.8'
/** Minimum major for Enhanced FLV v2 / Twitch dual AAC. */
const FFMPEG_MIN_MAJOR = 8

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
  if (plat.os === 'linux' && plat.arch === 'arm64') {
    return 'deno-aarch64-unknown-linux-gnu.zip'
  }
  if (plat.os === 'linux' && plat.arch === 'x64') {
    return 'deno-x86_64-unknown-linux-gnu.zip'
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

function readffmpegmajor(binpath: string): number {
  try {
    const ver = execFileSync(binpath, ['-version'], { encoding: 'utf8' })
    // BtbN prints "n8.1-..."; evermeet / Martin Riedl print "8.0-...".
    return Number((/ffmpeg version n?(\d+)/.exec(ver) || [])[1] || 0)
  } catch {
    return 0
  }
}

function readffprobemajor(binpath: string): number {
  try {
    const ver = execFileSync(binpath, ['-version'], { encoding: 'utf8' })
    return Number((/ffprobe version n?(\d+)/.exec(ver) || [])[1] || 0)
  } catch {
    return 0
  }
}

/** Skip download when a static binary already reports major >= min. */
function ffmpegneedsfetch(outdir: string, binname: string): boolean {
  const dest = path.join(outdir, binname)
  if (!existsSync(dest)) {
    return true
  }
  const major = binname.startsWith('ffprobe')
    ? readffprobemajor(dest)
    : readffmpegmajor(dest)
  if (major < FFMPEG_MIN_MAJOR) {
    console.warn(
      `vendor ${binname} major ${major} < ${FFMPEG_MIN_MAJOR}; refetch`,
    )
    return true
  }
  return false
}

function clearffmpegstamp(outdir: string): void {
  const stamp = path.join(outdir, 'ffmpeg.version')
  if (existsSync(stamp)) {
    try {
      unlinkSync(stamp)
      console.log(`removed leftover ${stamp}`)
    } catch {
      // ignore
    }
  }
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

function assertffmpegmajor(outdir: string, binname: string): void {
  const dest = path.join(outdir, binname)
  if (!existsSync(dest)) {
    throw new Error(`ffmpeg binary missing after fetch: ${dest}`)
  }
  const major = binname.startsWith('ffprobe')
    ? readffprobemajor(dest)
    : readffmpegmajor(dest)
  if (major < FFMPEG_MIN_MAJOR) {
    throw new Error(
      `vendor ${binname} major ${major} < ${FFMPEG_MIN_MAJOR} after download`,
    )
  }
  console.log(`vendor ${binname} major ${major}`)
}

/** BtbN static linux gpl 8.1 (same family as the Windows pin). */
async function fetchbtbnlinux(
  outdir: string,
  plat: PLATFORM_TARGET,
  bin: 'ffmpeg' | 'ffprobe',
  destname: string,
) {
  const archslug = plat.arch === 'arm64' ? 'linuxarm64' : 'linux64'
  const archivename = `ffmpeg-n8.1-latest-${archslug}-gpl-8.1.tar.xz`
  const archive = path.join(outdir, archivename)
  const extractdir = path.join(outdir, `ffmpeg-extract-${archslug}`)
  if (bin === 'ffmpeg' || !existsSync(extractdir)) {
    await download(
      `https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/${archivename}`,
      archive,
    )
    rmSync(extractdir, { recursive: true, force: true })
    mkdirSync(extractdir, { recursive: true })
    execFileSync('tar', ['-xJf', archive, '-C', extractdir], {
      stdio: 'inherit',
    })
  }
  const candidates = execFileSync(
    'find',
    [extractdir, '-type', 'f', '-path', `*/bin/${bin}`],
    { encoding: 'utf8' },
  )
    .trim()
    .split('\n')
    .filter(Boolean)
  const found = candidates[0]
  if (!found) {
    throw new Error(`BtbN extract missing bin/${bin} under ${extractdir}`)
  }
  const dest = path.join(outdir, destname)
  try {
    unlinkSync(dest)
  } catch {
    // ignore
  }
  copyFileSync(found, dest)
  chmodSync(dest, 0o755)
}

async function fetchffmpeg(outdir: string, plat: PLATFORM_TARGET) {
  const ffmpegname = plat.os === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
  clearffmpegstamp(outdir)
  if (!ffmpegneedsfetch(outdir, ffmpegname)) {
    return
  }

  if (plat.os === 'darwin' && plat.arch === 'arm64') {
    const archive = path.join(outdir, 'ffmpeg-martin-riedl-arm64.zip')
    await download(
      'https://ffmpeg.martin-riedl.de/redirect/latest/macos/arm64/release/ffmpeg.zip',
      archive,
    )
    await unzipone(archive, outdir, 'ffmpeg', ffmpegname, plat)
  } else if (plat.os === 'darwin' && plat.arch === 'x64') {
    const archive = path.join(outdir, 'ffmpeg-8.0-evermeet.zip')
    await download('https://evermeet.cx/ffmpeg/ffmpeg-8.0.zip', archive)
    await unzipone(archive, outdir, 'ffmpeg', ffmpegname, plat)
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
  } else if (
    plat.os === 'linux' &&
    (plat.arch === 'x64' || plat.arch === 'arm64')
  ) {
    await fetchbtbnlinux(outdir, plat, 'ffmpeg', ffmpegname)
  } else {
    throw new Error(`unsupported os for ffmpeg fetch: ${plat.os}-${plat.arch}`)
  }
  assertffmpegmajor(outdir, ffmpegname)
}

async function fetchffprobe(outdir: string, plat: PLATFORM_TARGET) {
  const probename = plat.os === 'win32' ? 'ffprobe.exe' : 'ffprobe'
  clearffmpegstamp(outdir)
  if (!ffmpegneedsfetch(outdir, probename)) {
    return
  }

  if (plat.os === 'darwin' && plat.arch === 'arm64') {
    const archive = path.join(outdir, 'ffprobe-martin-riedl-arm64.zip')
    await download(
      'https://ffmpeg.martin-riedl.de/redirect/latest/macos/arm64/release/ffprobe.zip',
      archive,
    )
    await unzipone(archive, outdir, 'ffprobe', probename, plat)
  } else if (plat.os === 'darwin' && plat.arch === 'x64') {
    const archive = path.join(outdir, 'ffprobe-8.0-evermeet.zip')
    await download('https://evermeet.cx/ffmpeg/ffprobe-8.0.zip', archive)
    await unzipone(archive, outdir, 'ffprobe', probename, plat)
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
  } else if (
    plat.os === 'linux' &&
    (plat.arch === 'x64' || plat.arch === 'arm64')
  ) {
    await fetchbtbnlinux(outdir, plat, 'ffprobe', probename)
  } else {
    throw new Error(`unsupported os for ffprobe fetch: ${plat.os}-${plat.arch}`)
  }
  assertffmpegmajor(outdir, probename)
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

/** Sidecars into <mediapiperoot>/vendor/<os>-<arch>/ (resolveffmpeg dev path). */
export async function fetchmediapipebinaries(mediapiperoot: string) {
  const targets = parsetargets()
  for (const plat of targets) {
    const outdir = path.join(mediapiperoot, 'vendor', plat.key)
    mkdirSync(outdir, { recursive: true })
    console.log(`fetch binaries -> ${outdir}`)
    await fetchytdlp(outdir, plat)
    await fetchdeno(outdir, plat)
    await fetchffmpeg(outdir, plat)
    await fetchffprobe(outdir, plat)
  }
  console.log('fetch-binaries done')
}
