import { execFileSync } from 'node:child_process'
import fs from 'node:fs'

import { app } from 'electron'

import { resolveffmpeg } from './bins'

const FFMPEG_MIN_MAJOR = 8

function readffmpegmajor(binpath: string): number {
  try {
    const ver = execFileSync(binpath, ['-version'], { encoding: 'utf8' })
    return Number((ver.match(/ffmpeg version (\d+)/) || [])[1] || 0)
  } catch {
    return 0
  }
}

/** Resolve bundled or PATH ffmpeg for RTMP egress. */
export function resolvefmpegpath(): string {
  const override = String(process.env.MP_FFMPEG || '').trim()
  if (override && fs.existsSync(override)) {
    return override
  }
  const resourceroot = app.isPackaged ? process.resourcesPath : app.getAppPath()
  const bundled = resolveffmpeg(resourceroot)
  if (fs.existsSync(bundled) && readffmpegmajor(bundled) >= FFMPEG_MIN_MAJOR) {
    return bundled
  }
  return process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
}
