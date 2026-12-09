/**
 * Tap live/VOD MediaStreams and push s16le PCM to main via mpaudio IPC.
 * AudioWorklet runs on the audio thread. ScriptProcessor ran on the main
 * thread, so a busy capture loop stalled the whole AudioContext and the
 * mix went silent.
 */
import { float32tos16le, interleaveplanar } from '../src/shared/pcmaudio'

export type MS_PCM_BRIDGE = {
  start: (opts: { dualaudio: boolean }) => Promise<void>
  stop: () => void
}

const WORKLET_NAME = 'mp-pcm-tap'
const WORKLET_BATCH = 2048

const WORKLET_SOURCE = `
class MpPcmTap extends AudioWorkletProcessor {
  constructor() {
    super()
    this.batch = ${WORKLET_BATCH}
    this.left = new Float32Array(this.batch)
    this.right = new Float32Array(this.batch)
    this.filled = 0
    this.busy = false
    this.port.onmessage = () => {
      this.busy = false
    }
  }
  flush() {
    if (this.filled < 1) {
      return
    }
    const n = this.filled
    this.filled = 0
    if (this.busy) {
      return
    }
    this.busy = true
    const left = this.left.slice(0, n)
    const right = this.right.slice(0, n)
    this.port.postMessage({ left: left, right: right }, [left.buffer, right.buffer])
  }
  process(inputs) {
    const input = inputs[0]
    if (!input || !input[0]) {
      return true
    }
    const ch0 = input[0]
    const ch1 = input[1] || ch0
    const n = ch0.length
    if (this.filled + n > this.batch) {
      this.flush()
    }
    if (this.filled + n <= this.batch) {
      this.left.set(ch0, this.filled)
      this.right.set(ch1, this.filled)
      this.filled += n
    }
    if (this.filled >= this.batch) {
      this.flush()
    }
    return true
  }
}
registerProcessor('${WORKLET_NAME}', MpPcmTap)
`

type TAP = {
  source: MediaStreamAudioSourceNode
  node: AudioWorkletNode
  silent: GainNode
}

const addedcontexts = new WeakSet<AudioContext>()

async function ensureworklet(ctx: AudioContext): Promise<void> {
  if (addedcontexts.has(ctx)) {
    return
  }
  const blob = new Blob([WORKLET_SOURCE], { type: 'application/javascript' })
  const url = URL.createObjectURL(blob)
  try {
    await ctx.audioWorklet.addModule(url)
    addedcontexts.add(ctx)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function createpcmaudiobridge(
  ctx: AudioContext,
  live: MediaStream,
  vod: MediaStream,
): MS_PCM_BRIDGE {
  const taps: TAP[] = []
  let active = false

  function teardown() {
    active = false
    for (const tap of taps) {
      tap.node.port.onmessage = null
      try {
        tap.node.disconnect()
      } catch {
        // ignore
      }
      try {
        tap.source.disconnect()
      } catch {
        // ignore
      }
      try {
        tap.silent.disconnect()
      } catch {
        // ignore
      }
    }
    taps.length = 0
  }

  function attach(bus: 'live' | 'vod', stream: MediaStream) {
    if (!stream.getAudioTracks().length) {
      return
    }
    const source = ctx.createMediaStreamSource(stream)
    const node = new AudioWorkletNode(ctx, WORKLET_NAME, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    })
    node.channelCountMode = 'max'
    node.port.onmessage = (ev: MessageEvent) => {
      if (!active || !window.mpaudio) {
        node.port.postMessage(0)
        return
      }
      const data = ev.data as { left?: Float32Array; right?: Float32Array }
      const left = data.left
      const right = data.right
      if (!left || !right || left.length < 1) {
        node.port.postMessage(0)
        return
      }
      const interleaved = interleaveplanar(left, right)
      const pcm = float32tos16le(interleaved)
      void window.mpaudio.write({ bus, pcm }).then(
        () => {
          node.port.postMessage(0)
        },
        () => {
          node.port.postMessage(0)
        },
      )
    }
    const silent = ctx.createGain()
    silent.gain.value = 0
    source.connect(node)
    node.connect(silent)
    silent.connect(ctx.destination)
    taps.push({ source, node, silent })
  }

  return {
    async start(opts) {
      teardown()
      await ensureworklet(ctx)
      if (ctx.state === 'suspended') {
        await ctx.resume()
      }
      active = true
      attach('live', live)
      if (opts.dualaudio) {
        attach('vod', vod)
      }
    },
    stop() {
      teardown()
    },
  }
}
