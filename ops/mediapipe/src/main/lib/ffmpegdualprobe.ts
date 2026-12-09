/** Probe whether ffmpeg can mux two AAC streams into one FLV. */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const cache = new Map<string, boolean>()

export function probedualaudioflv(ffmpeg: string): boolean {
  const key = String(ffmpeg || '').trim()
  if (!key) {
    return false
  }
  if (cache.has(key)) {
    return cache.get(key) === true
  }
  const outpath = path.join(os.tmpdir(), `mp-dual-flv-probe-${process.pid}.flv`)
  try {
    execFileSync(
      key,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'anullsrc=r=48000:cl=stereo',
        '-f',
        'lavfi',
        '-i',
        'anullsrc=r=48000:cl=stereo',
        '-map',
        '0:a',
        '-map',
        '1:a',
        '-c:a',
        'aac',
        '-t',
        '0.05',
        '-f',
        'flv',
        '-y',
        outpath,
      ],
      { timeout: 20000, stdio: ['ignore', 'ignore', 'pipe'] },
    )
    cache.set(key, true)
    return true
  } catch {
    cache.set(key, false)
    return false
  } finally {
    try {
      fs.unlinkSync(outpath)
    } catch {
      // ignore
    }
  }
}
