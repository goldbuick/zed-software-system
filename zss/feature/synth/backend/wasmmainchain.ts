/** Fixed Web Audio makeup after Daisy worklet (separate from WASM `#vol`). */
export const WASM_WEBAUDIO_OUTPUT_GAIN = 3

export type WASM_MAIN_CHAIN = {
  wired: boolean
  /** Worklet → this → destination; broadcast taps here. */
  outputgain: GainNode
}

/** Bridge: worklet → Gain(WASM_WEBAUDIO_OUTPUT_GAIN) → destination. FX live in WASM. */
export function wirewasmmainchain(
  ctx: AudioContext,
  worklet: AudioWorkletNode,
): WASM_MAIN_CHAIN {
  worklet.disconnect()
  worklet.channelCount = 1
  worklet.channelCountMode = 'explicit'
  worklet.channelInterpretation = 'speakers'
  ctx.destination.channelInterpretation = 'speakers'
  ctx.destination.channelCountMode = 'max'
  const outputgain = ctx.createGain()
  outputgain.gain.value = WASM_WEBAUDIO_OUTPUT_GAIN
  outputgain.channelCount = 1
  outputgain.channelCountMode = 'explicit'
  outputgain.channelInterpretation = 'speakers'
  worklet.connect(outputgain)
  outputgain.connect(ctx.destination)
  return { wired: true, outputgain }
}
