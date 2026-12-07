import fs from 'node:fs'

import { app } from 'electron'

import { resolveffmpeg } from './bins'

/** Resolve bundled or PATH ffmpeg for RTMP egress. */
export function resolvefmpegpath(): string {
  const override = String(
    process.env.MP_FFMPEG || process.env.MS_FFMPEG || '',
  ).trim()
  if (override && fs.existsSync(override)) {
    return override
  }
  const resourceroot = app.isPackaged ? process.resourcesPath : app.getAppPath()
  const bundled = resolveffmpeg(resourceroot)
  if (fs.existsSync(bundled)) {
    return bundled
  }
  return process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
}