/** Canvas-pixel scissor for one pane, from two projected NDC corners. */
export function panescreenscissor(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  bufwidth: number,
  bufheight: number,
): { x: number; y: number; width: number; height: number } {
  const leftndc = Math.min(ax, bx)
  const rightndc = Math.max(ax, bx)
  const bottomndc = Math.min(ay, by)
  const topndc = Math.max(ay, by)
  const left = Math.max(0, (leftndc * 0.5 + 0.5) * bufwidth)
  const right = Math.min(bufwidth, (rightndc * 0.5 + 0.5) * bufwidth)
  const bottom = Math.max(0, (bottomndc * 0.5 + 0.5) * bufheight)
  const top = Math.min(bufheight, (topndc * 0.5 + 0.5) * bufheight)
  const x = Math.floor(left)
  const y = Math.floor(bottom)
  return {
    x,
    y,
    width: Math.max(0, Math.ceil(right) - x),
    height: Math.max(0, Math.ceil(top) - y),
  }
}
