/** Float32 PCM helpers for RTMP audio egress (stereo s16le @ 48k). */

export const PCM_SAMPLE_RATE = 48000
export const PCM_CHANNELS = 2

/** Convert interleaved float32 (-1..1) to little-endian int16. */
export function float32tos16le(input: Float32Array): ArrayBuffer {
  const out = new Int16Array(input.length)
  for (let i = 0; i < input.length; ++i) {
    let s = input[i]
    if (s > 1) {
      s = 1
    } else if (s < -1) {
      s = -1
    }
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff)
  }
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength)
}

/** Interleave planar L/R float32 channels into one buffer. */
export function interleaveplanar(
  left: Float32Array,
  right: Float32Array,
): Float32Array {
  const n = Math.min(left.length, right.length)
  const out = new Float32Array(n * 2)
  for (let i = 0; i < n; ++i) {
    out[i * 2] = left[i]
    out[i * 2 + 1] = right[i]
  }
  return out
}
