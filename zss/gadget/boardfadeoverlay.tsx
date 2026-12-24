import { readboardcoveralphas, useBoardFade } from 'zss/gadget/fx/boardfade'
import { Dither } from 'zss/gadget/graphics/dither'
import { useScreenSize } from 'zss/gadget/userscreen'

/** Full-screen Bayer cover driven by `useBoardFade` (fade / wipe / iris). */
export function BoardFadeOverlay() {
  const alpha = useBoardFade((state) => state.alpha)
  const kind = useBoardFade((state) => state.kind)
  const { cols, rows } = useScreenSize()
  const alphas = readboardcoveralphas(kind, alpha, cols, rows)

  if (alpha <= 0 || cols < 1 || rows < 1) {
    return null
  }

  return (
    <group position={[0, 0, 950]}>
      <Dither width={cols} height={rows} alphas={alphas} />
    </group>
  )
}
