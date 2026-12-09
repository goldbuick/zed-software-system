import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import {
  BrowserWindow,
  app,
  clipboard,
  ipcMain,
  nativeImage,
  net,
  protocol,
} from 'electron'

import type { MS_DESTINATIONS_DISK } from '../shared/destinations'
import type {
  MQ_APP_STATE,
  MQ_EMIT,
  MQ_INVOKE_COMMAND,
  MQ_INVOKE_MAP,
} from '../shared/ipc'
import type { MQ_QUEUE_DISK } from '../shared/queue'

import { resolvenativecore } from './lib/bins'
import {
  type MS_ERTMP_JOB,
  type MS_GPU_INFO,
  startertmpjob,
  stopertmpjob,
} from './lib/ertmp'
import { probedualaudioflv } from './lib/ffmpegdualprobe'
import { resolvefmpegpath } from './lib/ffmpegpath'
import { type MP_NATIVE_RPC, startnativerpc } from './lib/nativerpc'
import { writepcmsocket } from './lib/pcmpipe'
import { type MS_RTMP_JOB, startrtmpjob, stoprtmpjob } from './lib/rtmpegress'

const APP_NAME = 'Zed Cafe Mediapipe'
const FALLBACK_WIDTH = 1280
const FALLBACK_HEIGHT = 720
const FALLBACK_FPS = 30
const FALLBACK_BITRATEK = 3500

const MAIN_WINDOW_WIDTH = 64
const MAIN_WINDOW_HEIGHT = 64

let mainwin: BrowserWindow | null = null
let nativerpc: MP_NATIVE_RPC | null = null
let mediacachedir = ''
let streaming = false
const rtmpjobs = new Map<string, MS_RTMP_JOB>()
let ertmpjob: MS_ERTMP_JOB | undefined

/** Store files and the media download cache are owned by the native core. */
function requirenativerpc(): MP_NATIVE_RPC {
  if (!nativerpc) {
    throw new Error('native rpc not ready')
  }
  return nativerpc
}

function readdestinations(): Promise<MS_DESTINATIONS_DISK> {
  return requirenativerpc().request<MS_DESTINATIONS_DISK>('read_destinations')
}

function stopegressinternal(): void {
  for (const job of rtmpjobs.values()) {
    stoprtmpjob(job)
  }
  rtmpjobs.clear()
  stopertmpjob(ertmpjob)
  ertmpjob = undefined
  streaming = false
  emitto('mp_streaming', { streaming: false })
}

async function readgpuinfo(): Promise<MS_GPU_INFO | undefined> {
  try {
    const info = (await app.getGPUInfo('complete')) as {
      gpuDevice?: {
        vendorId?: number
        deviceId?: number
        driverVendor?: string
        driverVersion?: string
        deviceString?: string
        active?: boolean
      }[]
      auxAttributes?: { glRenderer?: string }
    }
    const devices = Array.isArray(info.gpuDevice) ? info.gpuDevice : []
    const device =
      devices.find((d) => d.active === true) || devices[0] || undefined
    const name =
      String(device?.deviceString || '').trim() ||
      String(info.auxAttributes?.glRenderer || '').trim() ||
      String(device?.driverVendor || '').trim() ||
      'Electron GPU'
    if (!device && !info.auxAttributes?.glRenderer) {
      return undefined
    }
    return {
      name,
      vendorid: Number(device?.vendorId) || 0,
      deviceid: Number(device?.deviceId) || 0,
      driverversion: String(device?.driverVersion || '').trim() || undefined,
    }
  } catch {
    return undefined
  }
}

function writeaudiotojob(bus: 'live' | 'vod', buf: Buffer): boolean {
  let wrote = false
  if (ertmpjob) {
    const sock = bus === 'vod' ? ertmpjob.vodAudio : ertmpjob.liveAudio
    if (writepcmsocket(sock, buf)) {
      wrote = true
    } else if (sock?.destroyed) {
      if (bus === 'vod') {
        ertmpjob.vodAudio = null
      } else {
        ertmpjob.liveAudio = null
      }
    }
  }
  for (const job of rtmpjobs.values()) {
    const sock = bus === 'vod' ? job.vodAudio : job.liveAudio
    if (writepcmsocket(sock, buf)) {
      wrote = true
    } else if (sock?.destroyed) {
      if (bus === 'vod') {
        job.vodAudio = null
      } else {
        job.liveAudio = null
      }
    }
  }
  return wrote
}

function evenpositive(value: unknown, fallback: number): number {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n) || n < 2) {
    return fallback
  }
  return n % 2 === 0 ? n : n - 1
}

function clampfps(value: unknown): number {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n)) {
    return FALLBACK_FPS
  }
  return Math.min(60, Math.max(15, n))
}

function clampbitratek(value: unknown): number {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n)) {
    return FALLBACK_BITRATEK
  }
  return Math.min(8000, Math.max(500, n))
}

async function startegressinternal(args: {
  width?: number
  height?: number
  fps?: number
  bitratek?: number
  dualformat?: boolean
  dualaudio?: boolean
}): Promise<{
  ok: boolean
  error?: string
  dualaudio?: boolean
  detail?: string
}> {
  stopegressinternal()
  const disk = await readdestinations()
  const enabled = disk.destinations.filter((d) => d.enabled && d.streamkey)
  if (enabled.length === 0) {
    return { ok: false, error: 'no enabled destinations with stream keys' }
  }
  if (enabled.length > 1) {
    return {
      ok: false,
      error: 'multiple destinations enabled; set one dest',
    }
  }
  const dest = enabled[0]
  const ffmpeg = resolvefmpegpath()
  const width = evenpositive(args.width, FALLBACK_WIDTH)
  const height = evenpositive(args.height, FALLBACK_HEIGHT)
  const fps = clampfps(args.fps ?? disk.encode.fps)
  const bitratek = clampbitratek(args.bitratek ?? disk.encode.bitratek)
  const dualformat =
    typeof args.dualformat === 'boolean'
      ? args.dualformat
      : disk.encode.dualformat
  const wantdual =
    args.dualaudio === true &&
    dest.kind === 'twitch' &&
    disk.encode.enhanced !== false
  const probeok = wantdual ? probedualaudioflv(ffmpeg) : false
  if (wantdual && !probeok) {
    return {
      ok: false,
      error:
        'enhanced needs ffmpeg dual-AAC FLV (probe failed). Turn enhanced off for classic, or install vendor ffmpeg 8 / set MP_FFMPEG',
    }
  }
  const dualaudio = wantdual && probeok
  try {
    if (dest.kind === 'twitch') {
      const gpu = await readgpuinfo()
      ertmpjob = await startertmpjob({
        ffmpeg,
        streamkey: dest.streamkey,
        width,
        height,
        vwidth: height,
        vheight: width,
        fps,
        dualformat,
        bitratek,
        dualaudio,
        enhanced: wantdual,
        gpu,
      })
      ertmpjob.process.on('exit', (code) => {
        if (streaming) {
          emitto('mp_dest_error', {
            id: dest.id,
            error: `twitch egress exited ${code ?? '?'}`,
          })
        }
      })
      ertmpjob.process.stderr?.on('data', (buf: Buffer) => {
        const text = buf.toString('utf8').trim()
        if (text) {
          emitto('mp_status', { status: `twitch: ${text.slice(0, 120)}` })
        }
      })
    } else {
      if (!dest.rtmpurl) {
        return { ok: false, error: `${dest.id}: missing rtmp url` }
      }
      const job = await startrtmpjob(dest.id, {
        ffmpeg,
        rtmpurl: dest.rtmpurl,
        streamkey: dest.streamkey,
        width,
        height,
        fps,
        bitratek,
      })
      job.process.on('exit', (code) => {
        if (streaming) {
          emitto('mp_dest_error', {
            id: dest.id,
            error: `egress exited ${code ?? '?'}`,
          })
        }
      })
      job.process.stderr?.on('data', (buf: Buffer) => {
        const text = buf.toString('utf8').trim()
        if (text) {
          emitto('mp_status', {
            status: `${dest.id}: ${text.slice(0, 120)}`,
          })
        }
      })
      rtmpjobs.set(dest.id, job)
    }
  } catch (err) {
    stopegressinternal()
    return {
      ok: false,
      error: `${dest.id}: ${err instanceof Error ? err.message : String(err)}`,
    }
  }
  if (rtmpjobs.size === 0 && !ertmpjob) {
    return { ok: false, error: 'failed to start destination' }
  }
  streaming = true
  emitto('mp_streaming', { streaming: true })
  const activeDual = ertmpjob?.dualaudio === true
  return {
    ok: true,
    dualaudio: activeDual,
    detail: activeDual ? 'dual audio live+vod' : undefined,
  }
}

function iconpath(): string {
  const icns = path.join(app.getAppPath(), 'resources', 'icons', 'icon.icns')
  if (process.platform === 'darwin' && fs.existsSync(icns)) {
    return icns
  }
  return path.join(app.getAppPath(), 'resources', 'icons', 'icon.png')
}

function applyappicon(): void {
  const iconfile = iconpath()
  if (!fs.existsSync(iconfile)) {
    return
  }
  const image = nativeImage.createFromPath(iconfile)
  if (image.isEmpty()) {
    return
  }
  if (process.platform === 'darwin' && app.dock) {
    void app.dock.setIcon(image)
  }
}

function resourceroot(): string {
  return app.isPackaged ? process.resourcesPath : app.getAppPath()
}

const emitto: MQ_EMIT = (event, payload) => {
  if (mainwin && !mainwin.isDestroyed()) {
    mainwin.webContents.send(event, payload)
  }
}

function mediapathallowed(requested: string): string {
  const trimmed = String(requested || '').trim()
  if (!path.isAbsolute(trimmed)) {
    throw new Error('path must be absolute')
  }
  const canonical = fs.realpathSync(trimmed)
  const cachecanonical = fs.realpathSync(mediacachedir)
  if (!canonical.startsWith(cachecanonical)) {
    throw new Error('path outside media cache')
  }
  if (!fs.statSync(canonical).isFile()) {
    throw new Error('not a file')
  }
  return canonical
}

function registermediaprotocol(): void {
  protocol.handle('mqmedia', async (request) => {
    try {
      const prefix = 'mqmedia://local/'
      if (!request.url.startsWith(prefix)) {
        return new Response('bad mqmedia url', { status: 400 })
      }
      const filepath = mediapathallowed(
        decodeURIComponent(request.url.slice(prefix.length)),
      )
      return net.fetch(pathToFileURL(filepath).toString())
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return new Response(message, { status: 403 })
    }
  })
}

function createmainwindow(): void {
  if (mainwin && !mainwin.isDestroyed()) {
    return
  }
  mainwin = new BrowserWindow({
    width: MAIN_WINDOW_WIDTH,
    height: MAIN_WINDOW_HEIGHT,
    useContentSize: true,
    resizable: false,
    maximizable: false,
    show: false,
    title: APP_NAME,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
    icon: iconpath(),
  })
  if (process.env.ELECTRON_RENDERER_URL) {
    void mainwin.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainwin.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'))
  }
  mainwin.on('closed', () => {
    mainwin = null
  })
}

/** Registers one invoke channel against the shared command map. */
function handleinvoke<K extends MQ_INVOKE_COMMAND>(
  cmd: K,
  oninvoke: (
    args: MQ_INVOKE_MAP[K]['args'],
  ) => MQ_INVOKE_MAP[K]['result'] | Promise<MQ_INVOKE_MAP[K]['result']>,
): void {
  ipcMain.handle(cmd, (_event, args: MQ_INVOKE_MAP[K]['args']) =>
    oninvoke(args),
  )
}

/** Invoke channel answered by the native core method of the same name. */
function handlenative<K extends MQ_INVOKE_COMMAND>(cmd: K): void {
  handleinvoke(cmd, (args) =>
    requirenativerpc().request<MQ_INVOKE_MAP[K]['result']>(cmd, args),
  )
}

function wireipc(): void {
  handleinvoke('get_state', () =>
    requirenativerpc().request<MQ_APP_STATE>('read_download_status'),
  )

  handleinvoke('copy_text', (args) => {
    const text = String((args && args.text) || '').trim()
    if (!text) {
      throw new Error('nothing to copy')
    }
    clipboard.writeText(text)
    return true
  })

  handleinvoke('resize_main_window', () => {
    // Always-headless helper: window stays hidden and fixed-size.
    return null
  })

  handleinvoke('set_media_cookies_browser', async (args) => {
    const browser = String((args && args.browser) || '')
      .trim()
      .toLowerCase()
    const saved = await requirenativerpc().request<{ cookiesbrowser: string }>(
      'write_settings',
      { cookiesbrowser: browser },
    )
    return requirenativerpc().request<string>('set_cookies_browser', {
      browser: saved.cookiesbrowser,
    })
  })

  handlenative('start_media_download')
  handlenative('start_media_prep')
  handlenative('probe_media_meta')
  handlenative('probe_media_batch')
  handlenative('expand_media_playlist')
  handlenative('cancel_media_download')
  handlenative('cancel_media_prep')
  handlenative('read_media_prep_state')
  handlenative('read_media_prep_jobs')
  handlenative('take_media_prep_ready')
  handlenative('prune_media_queue_cache')
  handlenative('clear_media_downloads')
  handlenative('get_media_download_state')

  handleinvoke('read_media_file', (args) => {
    const requested = String((args && args.path) || '')
    const devpath = process.env.MQ_DEV_PLAYBACK_PATH
    if (devpath) {
      const trimmed = requested.trim()
      const canonical = fs.realpathSync(trimmed)
      const devcanonical = fs.realpathSync(devpath)
      if (canonical === devcanonical && fs.statSync(canonical).isFile()) {
        return fs.readFileSync(canonical)
      }
    }
    const allowed = mediapathallowed(requested)
    return fs.readFileSync(allowed)
  })

  handleinvoke('write_text_file', (args) => {
    const filepath = String((args && args.path) || '').trim()
    const text = String((args && args.text) ?? '')
    if (!filepath) {
      throw new Error('path required')
    }
    fs.mkdirSync(path.dirname(filepath), { recursive: true })
    fs.writeFileSync(filepath, text, 'utf8')
    return true
  })

  const resolvepeer = (override?: string) => {
    const forced =
      String(override || '').trim() ||
      String(
        process.env.MP_PEER_ID ||
          process.env.MQ_PEER_ID ||
          process.env.MS_PEER_ID ||
          '',
      ).trim()
    return requirenativerpc().request<{ seed: string; peerid: string }>(
      'resolve_mp_peer_id',
      { overridepeerid: forced },
    )
  }

  handleinvoke('resolve_mq_peer_id', () => resolvepeer())

  handleinvoke('resolve_mp_peer_id', (args) => {
    const override =
      args && typeof args === 'object' && 'overridepeerid' in args
        ? String(args.overridepeerid || '')
        : ''
    return resolvepeer(override)
  })

  handleinvoke('read_destinations', () => readdestinations())

  handleinvoke('write_destinations', async (args) => {
    await requirenativerpc().request('write_destinations', { disk: args.disk })
    return { ok: true }
  })

  handleinvoke('ffmpeg_path', () => ({ path: resolvefmpegpath() }))

  handleinvoke('start_egress', async (args) =>
    startegressinternal(
      args && typeof args === 'object'
        ? (args as {
            width?: number
            height?: number
            fps?: number
            bitratek?: number
            dualformat?: boolean
            dualaudio?: boolean
          })
        : {},
    ),
  )

  handleinvoke('stop_egress', () => {
    stopegressinternal()
    return { ok: true }
  })

  handleinvoke('read_media_queue', () =>
    requirenativerpc().request<MQ_QUEUE_DISK>('read_media_queue'),
  )

  handleinvoke('write_media_queue', (args) =>
    requirenativerpc().request<boolean>('write_media_queue', args),
  )

  let videowritebusy = false
  ipcMain.handle(
    'write_video_frame',
    (
      _event,
      args: {
        destid?: string
        rgba: ArrayBuffer
        width: number
        height: number
      },
    ) => {
      if (!streaming || videowritebusy) {
        return { ok: false }
      }
      videowritebusy = true
      try {
        const buf = Buffer.from(args.rgba)
        const destid = String(args.destid || '').trim()
        if (destid && rtmpjobs.has(destid)) {
          const job = rtmpjobs.get(destid)
          return { ok: writepcmsocket(job?.process.stdin ?? null, buf) }
        }
        let wrote = false
        for (const job of rtmpjobs.values()) {
          if (writepcmsocket(job.process.stdin, buf)) {
            wrote = true
          }
        }
        if (ertmpjob && writepcmsocket(ertmpjob.process.stdin, buf)) {
          wrote = true
        }
        return { ok: wrote }
      } finally {
        videowritebusy = false
      }
    },
  )

  ipcMain.handle(
    'write_audio_frame',
    (
      _event,
      args: {
        bus?: string
        pcm: ArrayBuffer
      },
    ) => {
      if (!streaming) {
        return { ok: false }
      }
      const bus = args.bus === 'vod' ? 'vod' : 'live'
      const buf = Buffer.from(args.pcm)
      return { ok: writeaudiotojob(bus, buf) }
    },
  )
}

if (!app) {
  console.error('electron.app is undefined')
  process.exit(1)
}

if (typeof app.setName === 'function') {
  app.setName(APP_NAME)
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'mqmedia',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: true,
    },
  },
])

app.commandLine.appendSwitch('disable-background-timer-throttling')
app.commandLine.appendSwitch('disable-renderer-backgrounding')
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')

void app
  .whenReady()
  .then(async () => {
    applyappicon()
    if (process.platform === 'darwin' && app.dock) {
      app.dock.hide()
    }
    // Electron accepts 'cache' at runtime; @types/electron omits it from PathName.
    mediacachedir = path.join(
      (app.getPath as (name: string) => string)('cache'),
      'mediapipe',
    )
    registermediaprotocol()
    nativerpc = startnativerpc(
      resolvenativecore(resourceroot()),
      app.getPath('userData'),
      resourceroot(),
      mediacachedir,
      emitto,
    )
    await requirenativerpc().request<boolean>('warm_ejs_cache')
    wireipc()
    // Boot cookies: MQ_COOKIES_BROWSER (not persisted), else settings.json.
    const envcookies = String(process.env.MQ_COOKIES_BROWSER || '')
      .trim()
      .toLowerCase()
    const bootcookies = envcookies
      ? Promise.resolve(envcookies)
      : requirenativerpc()
          .request<{ cookiesbrowser: string }>('read_settings')
          .then((settings) => settings.cookiesbrowser)
    await requirenativerpc().request<string>('set_cookies_browser', {
      browser: await bootcookies,
    })
    createmainwindow()
  })
  .catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err)
    console.error(`mediapipe boot failed: ${message}`)
    app.exit(1)
  })

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('activate', () => {
  applyappicon()
  if (!mainwin) {
    createmainwindow()
  }
})

app.on('before-quit', () => {
  stopegressinternal()
  nativerpc?.stop()
})
