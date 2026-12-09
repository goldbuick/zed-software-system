/** Horizontal 16:9 letterbox + vertical 9:16 crop with drag offset. */

export type MS_COMPOSITOR = {
  hcanvas: HTMLCanvasElement
  vcanvas: HTMLCanvasElement
  cropoffsetx: number
  resize: (width: number, height: number) => void
  draw: (source: CanvasImageSource, sw: number, sh: number) => void
  readhrgba: () => ImageData
}

/** WHIP-aligned fallback when capture size is unknown. */
const DEFAULT_H_W = 1280
const DEFAULT_H_H = 720

function evenpositive(value: number, fallback: number): number {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n) || n < 2) {
    return fallback
  }
  return n % 2 === 0 ? n : n - 1
}

export function createcompositor(
  hcanvas: HTMLCanvasElement,
  vcanvas: HTMLCanvasElement,
): MS_COMPOSITOR {
  let hw = DEFAULT_H_W
  let hh = DEFAULT_H_H
  hcanvas.width = hw
  hcanvas.height = hh
  vcanvas.width = hh
  vcanvas.height = hw
  let cropoffsetx = 0.5
  const hctxraw = hcanvas.getContext('2d', { willReadFrequently: true })
  const vctxraw = vcanvas.getContext('2d', { willReadFrequently: true })
  if (!hctxraw || !vctxraw) {
    throw new Error('canvas 2d unavailable')
  }
  const hctx = hctxraw
  const vctx = vctxraw

  function resize(width: number, height: number) {
    hw = evenpositive(width, DEFAULT_H_W)
    hh = evenpositive(height, DEFAULT_H_H)
    hcanvas.width = hw
    hcanvas.height = hh
    vcanvas.width = hh
    vcanvas.height = hw
  }

  function draw(source: CanvasImageSource, sw: number, sh: number) {
    hctx.fillStyle = '#000'
    hctx.fillRect(0, 0, hw, hh)
    const scale = Math.min(hw / sw, hh / sh)
    const dw = sw * scale
    const dh = sh * scale
    const dx = (hw - dw) / 2
    const dy = (hh - dh) / 2
    hctx.drawImage(source, dx, dy, dw, dh)

    const cropw = hh * (9 / 16)
    const maxx = Math.max(0, hw - cropw)
    const sx = Math.min(maxx, Math.max(0, cropoffsetx * maxx))
    vctx.fillStyle = '#000'
    vctx.fillRect(0, 0, hh, hw)
    vctx.drawImage(hcanvas, sx, 0, cropw, hh, 0, 0, hh, hw)
  }

  return {
    hcanvas,
    vcanvas,
    get cropoffsetx() {
      return cropoffsetx
    },
    set cropoffsetx(value: number) {
      cropoffsetx = Math.min(1, Math.max(0, value))
    },
    resize,
    draw,
    readhrgba: () => hctx.getImageData(0, 0, hw, hh),
  }
}

/** Crop frame width in H canvas pixels for current height. */
export function verticalcropwidth(height: number): number {
  return height * (9 / 16)
}
