/**
 * Tap live/VOD MediaStreams and push s16le PCM to main via mpaudio IPC.
 */
import {
  float32tos16le,
  interleaveplanar,
} from '../src/shared/pcmaudio'

export type MS_PCM_BRIDGE = {
  start: (opts: { dualaudio: boolean }) => Promise<void>
  stop: () => void
}

type SCRIPT_PROCESSOR = ScriptProcessorNode & {
  __mpbus?: 'live' | 'vod'
}

export function createpcmaudiobridge(
  ctx: AudioContext,
  live: MediaStream,
  vod: MediaStream,
): MS_PCM_BRIDGE {
  const nodes: SCRIPT_PROCESSOR[] = []
  let livesource: MediaStreamAudioSourceNode | null = null
  let vodsource: MediaStreamAudioSourceNode | null = null
  let silent: GainNode | null = null
  let active = false

  function teardown() {
    active = false
    for (const node of nodes) {
      try {
        node.onaudioprocess = null
        node.disconnect()
      } catch {
        // ignore
      }
    }
    nodes.length = 0
    if (livesource) {
      try {
        livesource.disconnect()
      } catch {
        // ignore
      }
      livesource = null
    }
    if (vodsource) {
      try {
        vodsource.disconnect()
      } catch {
        // ignore
      }
      vodsource = null
    }
    if (silent) {
      try {
        silent.disconnect()
      } catch {
        // ignore
      }
      silent = null
    }
  }

  function attach(bus: 'live' | 'vod', stream: MediaStream) {
    if (!stream.getAudioTracks().length) {
      return
    }
    const source = ctx.createMediaStreamSource(stream)
    const processor = ctx.createScriptProcessor(2048, 2, 2) as SCRIPT_PROCESSOR
    processor.__mpbus = bus
    processor.onaudioprocess = (ev) => {
      if (!active || !window.mpaudio) {
        return
      }
      const left = ev.inputBuffer.getChannelData(0)
      const right =
        ev.inputBuffer.numberOfChannels > 1
          ? ev.inputBuffer.getChannelData(1)
          : left
      const interleaved = interleaveplanar(left, right)
      const pcm = float32tos16le(interleaved)
      void window.mpaudio.write({ bus, pcm })
    }
    if (!silent) {
      silent = ctx.createGain()
      silent.gain.value = 0
      silent.connect(ctx.destination)
    }
    source.connect(processor)
    processor.connect(silent)
    nodes.push(processor)
    if (bus === 'live') {
      livesource = source
    } else {
      vodsource = source
    }
  }

  return {
    async start(opts) {
      teardown()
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
