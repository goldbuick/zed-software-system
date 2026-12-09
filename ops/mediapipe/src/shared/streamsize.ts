/** Cap RTMP encode size so RGBA IPC stays workable at 30fps. */

export const MS_STREAM_MAX_WIDTH = 1280
export const MS_STREAM_MAX_HEIGHT = 720

function evenpositive(value: number, fallback: number): number {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n) || n < 2) {
    return fallback
  }
  return n % 2 === 0 ? n : n - 1
}

/** Fit width/height inside max box; preserve aspect; even dimensions. */
export function clampstreamencodesize(
  width: number,
  height: number,
  maxw = MS_STREAM_MAX_WIDTH,
  maxh = MS_STREAM_MAX_HEIGHT,
): { width: number; height: number } {
  const srcw = evenpositive(width, maxw)
  const srch = evenpositive(height, maxh)
  const scale = Math.min(1, maxw / srcw, maxh / srch)
  return {
    width: evenpositive(srcw * scale, maxw),
    height: evenpositive(srch * scale, maxh),
  }
}
