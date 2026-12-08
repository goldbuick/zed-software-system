/**
 * Twitch Enhanced RTMP (eRTMP) publish via FFmpeg.
 * Live AAC = synth+board-TV; optional second AAC = synth-only VOD when dualaudio.
 * Falls back to classic ingest + single live mix when negotiation or probe fails.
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

export type MS_GPU_INFO = {
  name: string
  vendorid: number
  deviceid: number
}

export type MS_ERTMP_START = {
  ffmpeg: string
  streamkey: string
  width: number
  height: number
  vwidth: number
  vheight: number
  fps: number
  dualformat: boolean
  bitratek: number
  /** Request two AAC tracks (live + VOD). */
  dualaudio: boolean
  gpu?: MS_GPU_INFO
}

export type MS_ERTMP_JOB = {
  process: ChildProcess
  ingesturl: string
  liveAudio: net.Socket | null
  vodAudio: net.Socket | null
  dualaudio: boolean
  /** True when classic single-mix ingest was used instead of enhanced dual. */
  enhancedfallback: boolean
}

type TWITCH_CONFIG = {
  ingestEndpoints?: { url_template?: string; protocol?: string }[]
  encoderConfiguration?: unknown
}

function classicingest(streamkey: string): string {
  return `rtmp://live.twitch.tv/app/${streamkey.trim()}`
}

function pickingesturl(json: TWITCH_CONFIG, streamkey: string): string | null {
  const endpoints = json.ingestEndpoints || []
  for (const ep of endpoints) {
    const tmpl = String(ep.url_template || '').trim()
    if (tmpl.includes('{stream_key}')) {
      return tmpl.replace('{stream_key}', streamkey.trim())
    }
    if (tmpl) {
      return tmpl.endsWith('/')
        ? `${tmpl}${streamkey.trim()}`
        : `${tmpl}/${streamkey.trim()}`
    }
  }
  return null
}

/** Negotiate Twitch ingest; returns classic URL when enhanced config is unavailable. */
export async function fetchtwitchingest(
  streamkey: string,
  gpu?: MS_GPU_INFO,
): Promise<{ url: string; enhanced: boolean }> {
  const classic = classicingest(streamkey)
  const key = streamkey.trim()
  try {
    const body: Record<string, unknown> = {
      version: 1,
      encoding: {
        maximum_video_tracks: 1,
      },
      stream_key: key,
    }
    if (gpu) {
      body.gpu = [
        {
          name: gpu.name,
          vendor_id: gpu.vendorid,
          device_id: gpu.deviceid,
        },
      ]
    }
    const post = await fetch(
      'https://ingest.twitch.tv/api/v1/GetClientConfiguration',
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
      },
    )
    if (post.ok) {
      const json = (await post.json()) as TWITCH_CONFIG
      const url = pickingesturl(json, key)
      if (url) {
        return { url, enhanced: true }
      }
    }
  } catch {
    // try GET fallback
  }
  try {
    const res = await fetch(
      `https://ingest.twitch.tv/api/v1/client-config?key=${encodeURIComponent(key)}`,
      {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      },
    )
    if (res.ok) {
      const json = (await res.json()) as TWITCH_CONFIG
      const url = pickingesturl(json, key)
      if (url) {
        return { url, enhanced: true }
      }
    }
  } catch {
    // fall through
  }
  return { url: classic, enhanced: false }
}

export async function startertmpjob(
  opts: MS_ERTMP_START,
): Promise<MS_ERTMP_JOB> {
  const negotiated = await fetchtwitchingest(opts.streamkey, opts.gpu)
  const useDual = opts.dualaudio && negotiated.enhanced
  const enhancedfallback = opts.dualaudio && !useDual

  const liveport = await getfreeport()
  let vodport = 0
  if (useDual) {
    vodport = await getfreeport()
  }

  const args = buildrtmpegressargs({
    width: opts.width,
    height: opts.height,
    fps: opts.fps,
    bitratek: opts.bitratek,
    livepcmurl: tcplistenurl(liveport),
    vodpcmurl: useDual ? tcplistenurl(vodport) : undefined,
    dest: negotiated.url,
  })
  void opts.dualformat
  void opts.vwidth
  void opts.vheight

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
  let vodAudio: net.Socket | null = null
  if (useDual) {
    vodAudio = await connectpcmsocket(vodport)
  }

  return {
    process: child,
    ingesturl: negotiated.url.replace(opts.streamkey, '***'),
    liveAudio,
    vodAudio,
    dualaudio: useDual,
    enhancedfallback,
  }
}

export function stopertmpjob(job: MS_ERTMP_JOB | undefined): void {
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
