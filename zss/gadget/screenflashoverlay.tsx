import { useScreenFlash } from 'zss/gadget/fx/screenflash'
import { StaticDither } from 'zss/gadget/graphics/dither'
import { useScreenSize } from 'zss/gadget/userscreen'

/** Brief white Bayer flash, independent of board cover. */
export function ScreenFlashOverlay() {
  const flashuntil = useScreenFlash((state) => state.flashuntil)
  const { cols, rows } = useScreenSize()

  if (flashuntil <= Date.now() || cols < 1 || rows < 1) {
    return null
  }

  return (
    <group position={[0, 0, 960]}>
      <StaticDither width={cols} height={rows} alpha={1} color="#ffffff" />
    </group>
  )
}
