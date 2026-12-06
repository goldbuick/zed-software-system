import { apierror } from 'zss/device/api'
import { SOFTWARE } from 'zss/device/session'
import type { SabEngine } from 'zss/feature/synth/backend/sabengine'
import {
  getunlockedaudiocontext,
  setliveaudiocontext,
} from 'zss/feature/synth/backend/audiocontextunlock'
import { isofflineaudiocontext } from 'zss/feature/synth/backend/audiocontextutil'
import { ensurewasmcoep } from 'zss/feature/synth/backend/coopcoep'
import { initwasmfxsab } from 'zss/feature/synth/backend/wasmfxstate'
import { wirewasmmainchain } from 'zss/feature/synth/backend/wasmmainchain'
import {
  WASM_DEFAULT_BGPLAY_VOLUME,
  WASM_DEFAULT_MAIN_VOLUME,
  WASM_DEFAULT_PLAY_VOLUME,
  WASM_DEFAULT_TTS_VOLUME,
  initwasmmainsab,
  pushwasmmainsab,
} from 'zss/feature/synth/backend/wasmmainsab'
import { MAYBE } from 'zss/mapping/types'

import { DAISY_BUILD_ID } from './daisybuildid'
import { daisyasseturl } from './daisypaths'
import {
  isdaisylimiterbypass,
  isdaisymaincompbypass,
  isdaisysidechainbypass,
  isdaisysidechainkeymute,
} from './flags'

function asaudiocontext(ctx: BaseAudioContext): AudioContext {
  return ctx as AudioContext
}

export type DaisyEngine = SabEngine

let daisyengine: MAYBE<DaisyEngine>
let daisyloadinflight: MAYBE<Promise<DaisyEngine>>
let daisyready = false
let daisybroadcastdestination: MAYBE<MediaStreamAudioDestinationNode>
let daisybroadcasttap: MAYBE<GainNode>
/** Live speaker/broadcast bus after worklet (see WASM_WEBAUDIO_OUTPUT_GAIN). */
let daisyoutputgain: MAYBE<GainNode>
const daisyttssources = new Set<AudioBufferSourceNode>()
let daisykeepalive: MAYBE<ConstantSourceNode>

let daisyvol = WASM_DEFAULT_MAIN_VOLUME
let daisyplayvolume = WASM_DEFAULT_PLAY_VOLUME
let daisybgplayvolume = WASM_DEFAULT_BGPLAY_VOLUME
let daisyttsvolume = WASM_DEFAULT_TTS_VOLUME
let daisybootedbuildid = ''

function stopdaisyttssources() {
  for (const source of daisyttssources) {
    try {
      source.stop()
    } catch {
      // source may have ended
    }
  }
  daisyttssources.clear()
}

function disconnectdaisyoutputgain() {
  try {
    daisyoutputgain?.disconnect()
  } catch {
    //
  }
  daisyoutputgain = undefined
}

function teardowndaisyengine() {
  try {
    daisykeepalive?.stop()
    daisykeepalive?.disconnect()
  } catch {
    //
  }
  daisykeepalive = undefined
  stopdaisyttssources()
  try {
    daisybroadcasttap?.disconnect()
  } catch {
    //
  }
  daisybroadcasttap = undefined
  if (daisyengine) {
    try {
      daisyengine.audioWorkletNode.disconnect()
    } catch {
      //
    }
  }
  disconnectdaisyoutputgain()
  daisyengine = undefined
  daisyready = false
  daisyloadinflight = undefined
  daisybootedbuildid = ''
}

function daisymainbussabtail(): [number, number, number, number] {
  return [
    isdaisymaincompbypass() ? 1 : 0,
    isdaisysidechainbypass() ? 1 : 0,
    isdaisysidechainkeymute() ? 1 : 0,
    isdaisylimiterbypass() ? 1 : 0,
  ]
}

function pushdaisymainvolumes(maxi: DaisyEngine) {
  const [compbypass, scbypass, sckeymute, limbypass] = daisymainbussabtail()
  pushwasmmainsab(maxi, [
    daisyplayvolume,
    daisybgplayvolume,
    daisyttsvolume,
    compbypass,
    scbypass,
    sckeymute,
    daisyvol,
    limbypass,
  ])
}

function wirebroadcasttap(outputgain: GainNode) {
  const ctx = asaudiocontext(outputgain.context as AudioContext)
  daisybroadcastdestination ??= ctx.createMediaStreamDestination()
  daisybroadcasttap?.disconnect()
  daisybroadcasttap = ctx.createGain()
  daisybroadcasttap.gain.value = 1
  // Post Web Audio makeup so capture matches speakers.
  outputgain.connect(daisybroadcasttap)
  daisybroadcasttap.connect(daisybroadcastdestination)
}

function wireoutput(maxi: DaisyEngine) {
  maxi.audioWorkletNode.disconnect()
  disconnectdaisyoutputgain()
  if (isofflineaudiocontext(maxi.audioContext)) {
    maxi.audioWorkletNode.connect(maxi.audioContext.destination)
    return
  }
  const chain = wirewasmmainchain(audiocontext(maxi), maxi.audioWorkletNode)
  daisyoutputgain = chain.outputgain
  wirebroadcasttap(chain.outputgain)
}

function audiocontext(maxi: DaisyEngine): AudioContext {
  return asaudiocontext(maxi.audioContext)
}

function waitforaudiorunning(ctx: AudioContext) {
  if (ctx.state === 'running') {
    return Promise.resolve()
  }
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      ctx.removeEventListener('statechange', onstatechange)
      reject(
        new Error(
          `audio context not running (${ctx.state}) - interact with the page to unlock audio`,
        ),
      )
    }, 3000)

    function onstatechange() {
      if (ctx.state === 'running') {
        clearTimeout(timer)
        ctx.removeEventListener('statechange', onstatechange)
        resolve()
      }
    }

    ctx.addEventListener('statechange', onstatechange)
    void ctx.resume().catch((err: unknown) => {
      clearTimeout(timer)
      ctx.removeEventListener('statechange', onstatechange)
      reject(err instanceof Error ? err : new Error(String(err)))
    })
  })
}

function waitfornextframe() {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve())
  })
}

function waitfordaisyready(
  worklet: AudioWorkletNode,
  timeoutms = 8000,
): Promise<void> {
  const port = worklet.port
  return new Promise((resolve, reject) => {
    let laststage = 'none'

    function cleanup() {
      clearTimeout(timer)
      port.onmessage = null
      port.onmessageerror = null
    }

    const timer = setTimeout(() => {
      cleanup()
      reject(
        new Error(`daisy wasm dsp boot timed out (last stage: ${laststage})`),
      )
    }, timeoutms)

    port.onmessage = (event: MessageEvent) => {
      const data = event.data as {
        zss_dsp_ready?: number
        zss_dsp_error?: string
        zss_dsp_stage?: string
        zss_razzle_tag?: number
      }
      if (data?.zss_dsp_stage) {
        laststage = data.zss_dsp_stage
        return
      }
      if (data?.zss_dsp_ready) {
        if (data.zss_razzle_tag !== 2) {
          apierror(
            SOFTWARE,
            '',
            'daisy',
            'stale wasm - run yarn task run ops:daisy:build then hard refresh',
          )
        }
        cleanup()
        resolve()
      } else if (data?.zss_dsp_error) {
        cleanup()
        reject(new Error(data.zss_dsp_error))
      }
    }

    port.onmessageerror = () => {
      cleanup()
      reject(new Error('daisy worklet port message error'))
    }
  })
}

async function resumecontext(ctx: BaseAudioContext) {
  if (isofflineaudiocontext(ctx)) {
    return
  }
  const live = asaudiocontext(ctx)
  if (live.state === 'suspended') {
    await live.resume()
  }
  await waitforaudiorunning(live)
}

function wireworkletkeepalive(ctx: AudioContext, worklet: AudioWorkletNode) {
  daisykeepalive?.stop()
  daisykeepalive?.disconnect()
  const keepalive = ctx.createConstantSource()
  keepalive.offset.value = 0
  keepalive.connect(worklet, 0, 0)
  keepalive.start()
  daisykeepalive = keepalive
}

async function bootdaisyoncontext(ctx: BaseAudioContext): Promise<DaisyEngine> {
  await ensurewasmcoep()
  const wasmurl = daisyasseturl('zss_daisy.wasm')
  const processorurl = daisyasseturl('daisy-processor.js')
  await ctx.audioWorklet.addModule(processorurl)

  const wasmresponse = await fetch(wasmurl, { cache: 'no-store' })
  if (!wasmresponse.ok) {
    throw new Error(`failed to fetch ${wasmurl}`)
  }
  const wasmbytes = await wasmresponse.arrayBuffer()
  await WebAssembly.compile(wasmbytes)

  await resumecontext(ctx)

  const worklet = new AudioWorkletNode(ctx, 'zss-daisy-processor', {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [1],
  })
  worklet.channelCount = 1
  worklet.channelCountMode = 'explicit'
  worklet.channelInterpretation = 'speakers'

  if (!isofflineaudiocontext(ctx)) {
    const live = asaudiocontext(ctx)
    const chain = wirewasmmainchain(live, worklet)
    daisyoutputgain = chain.outputgain
    wireworkletkeepalive(live, worklet)
  } else {
    worklet.connect(ctx.destination)
  }

  let rejectprocessor: (err: Error) => void
  const processorfail = new Promise<void>((_, reject) => {
    rejectprocessor = reject
  })
  worklet.onprocessorerror = () => {
    rejectprocessor(new Error('daisy worklet processor error'))
  }

  await waitfornextframe()

  const bootbytes = wasmbytes.slice(0)
  const ready = Promise.race([waitfordaisyready(worklet), processorfail])
  worklet.port.postMessage({ zss_boot: 1, wasmbytes: bootbytes }, [bootbytes])
  await ready

  const engine: DaisyEngine = {
    audioContext: ctx,
    audioWorkletNode: worklet,
  }
  wireoutput(engine)
  const [compbypass, scbypass, sckeymute, limbypass] = daisymainbussabtail()
  initwasmmainsab(
    engine,
    daisyplayvolume,
    daisybgplayvolume,
    daisyttsvolume,
    compbypass,
    scbypass,
    sckeymute,
    daisyvol,
    limbypass,
  )
  initwasmfxsab(engine)
  daisybootedbuildid = DAISY_BUILD_ID
  return engine
}

export async function bootisolateddaisyengine(
  ctx: BaseAudioContext,
): Promise<DaisyEngine> {
  return bootdaisyoncontext(ctx)
}

export async function ensuredaisysynthwasm(): Promise<DaisyEngine> {
  if (daisyengine && daisyready && daisybootedbuildid === DAISY_BUILD_ID) {
    return daisyengine
  }
  if (daisyengine && daisybootedbuildid !== DAISY_BUILD_ID) {
    teardowndaisyengine()
  }

  daisyloadinflight ??= (async () => {
    try {
      const ctx = getunlockedaudiocontext()
      if (!ctx) {
        throw new Error(
          'audio context not unlocked - interact with the page to unlock audio',
        )
      }
      await resumecontext(ctx)
      const engine = await bootdaisyoncontext(ctx)
      daisyengine = engine
      setliveaudiocontext(asaudiocontext(engine.audioContext))
      daisyready = true
      return engine
    } catch (err) {
      daisyloadinflight = undefined
      throw err
    }
  })()

  return daisyloadinflight
}

export function startisolateddaisydsp(
  engine: DaisyEngine,
  playvolume: number,
  bgplayvolume: number,
  ttsvolume: number,
) {
  daisyplayvolume = playvolume
  daisybgplayvolume = bgplayvolume
  daisyttsvolume = ttsvolume
  // Offline / parity: write absolute SAB levels (main scale = unity).
  daisyvol = 100
  const [compbypass, scbypass, sckeymute, limbypass] = daisymainbussabtail()
  initwasmmainsab(
    engine,
    playvolume,
    bgplayvolume,
    ttsvolume,
    compbypass,
    scbypass,
    sckeymute,
    daisyvol,
    limbypass,
  )
  initwasmfxsab(engine)
}

/** Disconnect an OfflineAudioContext Daisy worklet without touching the live engine. */
export function teardownisolateddaisyengine(engine: DaisyEngine) {
  try {
    engine.audioWorkletNode.disconnect()
  } catch {
    //
  }
}

export function getdaisyengine(): MAYBE<DaisyEngine> {
  return daisyengine
}

export function getdaisyaudiocontext(): MAYBE<AudioContext> {
  const ctx = daisyengine?.audioContext
  if (ctx && !isofflineaudiocontext(ctx)) {
    return ctx as AudioContext
  }
  return getunlockedaudiocontext()
}

export function setdaisysynthmainvolume(volume: number) {
  daisyvol = volume
  const engine = daisyengine
  if (engine) {
    pushdaisymainvolumes(engine)
  }
}

export function setdaisysynthplayvolume(volume: number) {
  daisyplayvolume = volume
  const engine = daisyengine
  if (engine) {
    pushdaisymainvolumes(engine)
  }
}

export function setdaisysynthbgplayvolume(volume: number) {
  daisybgplayvolume = volume
  const engine = daisyengine
  if (engine) {
    pushdaisymainvolumes(engine)
  }
}

export function setdaisysynthttsvolume(volume: number) {
  daisyttsvolume = volume
  const engine = daisyengine
  if (engine) {
    pushdaisymainvolumes(engine)
  }
}

export function playdaisyaudiobuffer(audiobuffer: AudioBuffer) {
  const engine = daisyengine
  if (!engine) {
    return
  }

  const ctx = engine.audioContext
  const worklet = engine.audioWorkletNode
  const source = ctx.createBufferSource()
  source.buffer = audiobuffer
  const gain = ctx.createGain()
  gain.gain.value = 1
  gain.channelCount = 1
  gain.channelCountMode = 'explicit'
  gain.channelInterpretation = 'speakers'
  source.connect(gain)
  gain.connect(worklet, 0, 0)
  source.onended = () => {
    daisyttssources.delete(source)
  }
  source.start(0)
  daisyttssources.add(source)
}

export function getdaisybroadcastdestination(): MAYBE<MediaStreamAudioDestinationNode> {
  return daisybroadcastdestination
}

export function rewiredaisyoutput() {
  const engine = daisyengine
  if (engine) {
    wireoutput(engine)
  }
}
