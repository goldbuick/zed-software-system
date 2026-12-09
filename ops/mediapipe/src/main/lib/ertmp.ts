/**
 * Twitch Enhanced RTMP (eRTMP) publish via FFmpeg.
 * Live AAC = synth+board-TV; optional second AAC = synth-only VOD when dualaudio.
 * Enhanced requires dual-AAC FLV + eRTMP ingest -- fail loud if either is missing.
 * Negotiate via Twitch IVS GetClientConfiguration v3.
 */
import { type ChildProcess, spawn } from 'node:child_process'
import type net from 'node:net'
import os from 'node:os'

import {
  connectpcmsocket,
  endpcmsocket,
  getfreeport,
  tcplistenurl,
} from './pcmpipe'
import { buildrtmpegressargs } from './rtmpargs'

const TWITCH_V3_CONFIG_URL =
  'https://ingest.twitch.tv/api/v3/GetClientConfiguration'
const TWITCH_SCHEMA_VERSION = '2024-06-04'
const CLIENT_NAME = 'zed-cafe-mediapipe'
const CLIENT_VERSION = '1.12.19'

export type MS_GPU_INFO = {
  name: string
  vendorid: number
  deviceid: number
  driverversion?: string
  dedicatedvideomemory?: number
  sharedsystemmemory?: number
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
  /** Probe-gated: two AAC tracks (live + VOD) on enhanced ingest. */
  dualaudio: boolean
  /** User wants Twitch enhanced (dual live+VOD). */
  enhanced: boolean
  gpu?: MS_GPU_INFO
}

export type MS_ERTMP_JOB = {
  process: ChildProcess
  ingesturl: string
  liveAudio: net.Socket | null
  vodAudio: net.Socket | null
  dualaudio: boolean
}

type TWITCH_V3_ENDPOINT = {
  url_template?: string
  protocol?: string
  authentication?: string
}

type TWITCH_V3_CONFIG = {
  ingest_endpoints?: TWITCH_V3_ENDPOINT[]
  audio_configurations?: {
    live?: unknown[]
    vod?: unknown[]
  }
  meta?: { config_id?: string }
  status?: { result?: string; html_en_us?: string }
}

export type MS_TWITCH_NEGOTIATE = {
  streamkey: string
  width: number
  height: number
  fps: number
  bitratek: number
  vodtrackaudio: boolean
  gpu?: MS_GPU_INFO
}

function classicingest(streamkey: string): string {
  return `rtmp://live.twitch.tv/app/${streamkey.trim()}`
}

function maskingesturl(url: string): string {
  return url.replace(/(\/app\/)[^?]+/, '$1***')
}

function systemcaps(): Record<string, unknown> {
  const platform = process.platform
  const arch = process.arch
  const release = os.release()
  const name =
    platform === 'darwin'
      ? 'macOS'
      : platform === 'win32'
        ? 'Windows'
        : platform === 'linux'
          ? 'Linux'
          : platform
  return {
    arm: arch === 'arm64',
    arm_emulation: false,
    bits: 64,
    build: 0,
    name,
    release,
    revision: '0',
    version: release,
  }
}

function cpucaps(): Record<string, unknown> {
  const cpus = os.cpus()
  const first = cpus[0]
  return {
    logical_cores: cpus.length || 1,
    name: String(first?.model || 'cpu').trim() || 'cpu',
    physical_cores: Math.max(1, Math.ceil((cpus.length || 1) / 2)),
    speed: Number(first?.speed) || 0,
  }
}

/** Build Twitch/IVS v3 GetClientConfiguration body. */
export function buildtwitchv3configbody(
  opts: MS_TWITCH_NEGOTIATE,
): Record<string, unknown> {
  const key = opts.streamkey.trim()
  const gpu = opts.gpu
  const gpumodel = String(gpu?.name || '').trim() || 'GPU'
  const body: Record<string, unknown> = {
    authentication: key,
    service: 'IVS',
    schema_version: TWITCH_SCHEMA_VERSION,
    stream_attempt_start_time: new Date().toISOString(),
    client: {
      name: CLIENT_NAME,
      version: CLIENT_VERSION,
      supported_codecs: ['h264'],
    },
    capabilities: {
      cpu: cpucaps(),
      gaming_features: {
        game_dvr_enabled: false,
        hags_enabled: false,
      },
      gpu: gpu
        ? [
            {
              dedicated_video_memory: Number(gpu.dedicatedvideomemory) || 0,
              device_id: Number(gpu.deviceid) || 0,
              driver_version: String(gpu.driverversion || '0'),
              model: gpumodel,
              shared_system_memory: Number(gpu.sharedsystemmemory) || 0,
              vendor_id: Number(gpu.vendorid) || 0,
            },
          ]
        : [],
      memory: {
        free: os.freemem(),
        total: os.totalmem(),
      },
      system: systemcaps(),
    },
    preferences: {
      canvas_width: opts.width,
      canvas_height: opts.height,
      width: opts.width,
      height: opts.height,
      composition_gpu_index: 0,
      framerate: {
        numerator: opts.fps,
        denominator: 1,
      },
      maximum_video_tracks: 1,
      maximum_streaming_bandwidth: Math.max(1, opts.bitratek) * 1000,
      vod_track_audio: opts.vodtrackaudio === true,
    },
  }
  return body
}

/**
 * Parse v3 response into publish URL. Uses minted authentication + clientConfigId.
 * When vodtrackaudio was requested, require a non-empty audio_configurations.vod.
 */
export function parsetwitchv3config(
  json: TWITCH_V3_CONFIG,
  opts: { vodtrackaudio: boolean },
): { url: string; enhanced: boolean; error?: string } {
  const status = String(json.status?.result || '')
    .trim()
    .toLowerCase()
  if (status === 'error' || status === 'denied' || status === 'rejected') {
    const detail = String(json.status?.html_en_us || status).trim()
    return {
      url: '',
      enhanced: false,
      error: detail || 'Twitch eRTMP negotiation rejected',
    }
  }
  const configid = String(json.meta?.config_id || '').trim()
  if (!configid) {
    return {
      url: '',
      enhanced: false,
      error: 'Twitch eRTMP response missing config_id',
    }
  }
  const endpoints = Array.isArray(json.ingest_endpoints)
    ? json.ingest_endpoints
    : []
  let chosen: TWITCH_V3_ENDPOINT | undefined
  for (const ep of endpoints) {
    if (String(ep.protocol || '').toUpperCase() === 'RTMP') {
      chosen = ep
      break
    }
  }
  if (!chosen) {
    chosen = endpoints[0]
  }
  const tmpl = String(chosen?.url_template || '').trim()
  const auth = String(chosen?.authentication || '').trim()
  if (!tmpl || !auth) {
    return {
      url: '',
      enhanced: false,
      error: 'Twitch eRTMP response missing ingest endpoint',
    }
  }
  if (opts.vodtrackaudio) {
    const vod = json.audio_configurations?.vod
    if (!Array.isArray(vod) || vod.length === 0) {
      return {
        url: '',
        enhanced: false,
        error:
          'Twitch eRTMP did not grant a VOD audio track. Turn enhanced off for classic, or retry later',
      }
    }
  }
  const base = tmpl.includes('{stream_key}')
    ? tmpl.replace('{stream_key}', auth)
    : tmpl.endsWith('/')
      ? `${tmpl}${auth}`
      : `${tmpl}/${auth}`
  const sep = base.includes('?') ? '&' : '?'
  return {
    url: `${base}${sep}clientConfigId=${encodeURIComponent(configid)}`,
    enhanced: true,
  }
}

/** Choose publish URL. Enhanced must be dual on eRTMP; otherwise classic or error. */
export function picktwitchpublishurl(opts: {
  streamkey: string
  negotiated: { url: string; enhanced: boolean }
  dualaudio: boolean
  enhanced: boolean
}): { url: string; useDual: boolean; error?: string } {
  const classic = classicingest(opts.streamkey)
  if (!opts.enhanced) {
    return { url: classic, useDual: false }
  }
  const useDual = opts.dualaudio && opts.negotiated.enhanced
  if (!useDual) {
    if (!opts.dualaudio) {
      return {
        url: classic,
        useDual: false,
        error:
          'enhanced needs ffmpeg dual-AAC FLV (probe failed). Turn enhanced off for classic, or install vendor ffmpeg 8 / set MP_FFMPEG',
      }
    }
    return {
      url: classic,
      useDual: false,
      error:
        'enhanced needs Twitch eRTMP ingest; negotiation failed. Turn enhanced off for classic, or retry later',
    }
  }
  return { url: opts.negotiated.url, useDual: true }
}

/** Negotiate Twitch ingest via v3 GetClientConfiguration. */
export async function fetchtwitchingest(
  opts: MS_TWITCH_NEGOTIATE,
): Promise<{ url: string; enhanced: boolean; detail?: string }> {
  const classic = classicingest(opts.streamkey)
  if (!opts.gpu) {
    return {
      url: classic,
      enhanced: false,
      detail: 'GPU info required for Twitch eRTMP negotiation',
    }
  }
  try {
    const body = buildtwitchv3configbody(opts)
    const post = await fetch(TWITCH_V3_CONFIG_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12000),
    })
    const text = await post.text()
    let json: TWITCH_V3_CONFIG = {}
    try {
      json = JSON.parse(text) as TWITCH_V3_CONFIG
    } catch {
      return {
        url: classic,
        enhanced: false,
        detail: `Twitch eRTMP negotiation HTTP ${post.status}: non-JSON body`,
      }
    }
    if (!post.ok) {
      const detail = String(json.status?.html_en_us || '').trim()
      return {
        url: classic,
        enhanced: false,
        detail:
          detail ||
          `Twitch eRTMP negotiation HTTP ${post.status}`,
      }
    }
    const parsed = parsetwitchv3config(json, {
      vodtrackaudio: opts.vodtrackaudio,
    })
    if (!parsed.enhanced) {
      return {
        url: classic,
        enhanced: false,
        detail: parsed.error,
      }
    }
    return { url: parsed.url, enhanced: true }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return {
      url: classic,
      enhanced: false,
      detail: `Twitch eRTMP negotiation failed: ${msg}`,
    }
  }
}

export async function startertmpjob(
  opts: MS_ERTMP_START,
): Promise<MS_ERTMP_JOB> {
  const negotiated = await fetchtwitchingest({
    streamkey: opts.streamkey,
    width: opts.width,
    height: opts.height,
    fps: opts.fps,
    bitratek: opts.bitratek,
    vodtrackaudio: opts.enhanced && opts.dualaudio,
    gpu: opts.gpu,
  })
  const picked = picktwitchpublishurl({
    streamkey: opts.streamkey,
    negotiated,
    dualaudio: opts.dualaudio,
    enhanced: opts.enhanced,
  })
  if (picked.error) {
    const detail = negotiated.detail ? ` (${negotiated.detail})` : ''
    throw new Error(`${picked.error}${detail}`)
  }

  const liveport = await getfreeport()
  let vodport = 0
  if (picked.useDual) {
    vodport = await getfreeport()
  }

  const args = buildrtmpegressargs({
    width: opts.width,
    height: opts.height,
    fps: opts.fps,
    bitratek: opts.bitratek,
    livepcmurl: tcplistenurl(liveport),
    vodpcmurl: picked.useDual ? tcplistenurl(vodport) : undefined,
    dest: picked.url,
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
  if (picked.useDual) {
    vodAudio = await connectpcmsocket(vodport)
  }

  return {
    process: child,
    ingesturl: maskingesturl(picked.url),
    liveAudio,
    vodAudio,
    dualaudio: picked.useDual,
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
