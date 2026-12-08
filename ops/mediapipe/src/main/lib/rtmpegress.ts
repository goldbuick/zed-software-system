/**
 * Custom RTMP egress via FFmpeg (YouTube / TikTok / generic).
 * Video: raw RGBA on stdin; audio: s16le stereo PCM on TCP (live mix).
 */
import { type ChildProcess, spawn } from 'node:child_process'
import type net from 'node:net'

import {
  connectpcmsocket,
  endpcmsocket,
  getfreeport,
  tcplistenurl,
} from './pcmpipe'
import { buildrtmpegressargs } from './rtmpargs'

export type MS_RTMP_JOB = {
  id: string
  process: ChildProcess
  liveAudio: net.Socket | null
  vodAudio: net.Socket | null
  dualaudio: boolean
}

export type MS_RTMP_START = {
  ffmpeg: string
  rtmpurl: string
  streamkey: string
  width: number
  height: number
  fps: number
  bitratek: number
}

function joinrtmpurl(base: string, key: string): string {
  const trimmed = base.replace(/\/+$/, '')
  const k = key.trim()
  if (!k) {
    return trimmed
  }
  if (trimmed.includes('?')) {
    return `${trimmed}&${k}`
  }
  return `${trimmed}/${k}`
}

export async function startrtmpjob(
  id: string,
  opts: MS_RTMP_START,
): Promise<MS_RTMP_JOB> {
  const dest = joinrtmpurl(opts.rtmpurl, opts.streamkey)
  const liveport = await getfreeport()
  const args = buildrtmpegressargs({
    width: opts.width,
    height: opts.height,
    fps: opts.fps,
    bitratek: opts.bitratek,
    livepcmurl: tcplistenurl(liveport),
    dest,
  })
  const child = spawn(opts.ffmpeg, args, {
    stdio: ['pipe', 'ignore', 'pipe'],
  })
  child.stdin?.on('error', () => {
    try {
      child.stdin?.destroy()
    } catch {
      // ignore
    }
  })
  const liveAudio = await connectpcmsocket(liveport)
  return {
    id,
    process: child,
    liveAudio,
    vodAudio: null,
    dualaudio: false,
  }
}

export function stoprtmpjob(job: MS_RTMP_JOB | undefined): void {
  if (!job) {
    return
  }
  endpcmsocket(job.liveAudio)
  endpcmsocket(job.vodAudio)
  job.liveAudio = null
  job.vodAudio = null
  try {
    job.process.stdin?.end()
  } catch {
    // ignore
  }
  try {
    job.process.kill('SIGTERM')
  } catch {
    // ignore
  }
}
