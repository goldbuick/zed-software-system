import { useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { BufferAttribute, BufferGeometry } from 'three'
import { RUNTIME } from 'zss/config'
import {
  CHARS_PER_ROW,
  CHAR_HEIGHT,
  CHAR_WIDTH,
  SPRITE,
} from 'zss/gadget/data/types'
import { useGadgetClient } from 'zss/gadget/data/zustandstores'
import { time } from 'zss/gadget/display/anim'
import { useSpritePool } from 'zss/gadget/display/spritepool'
import {
  createBillboardsMaterial,
  createSpritesMaterial,
} from 'zss/gadget/display/sprites'
import { useMedia } from 'zss/gadget/media'
import { ispresent } from 'zss/mapping/types'
import { BOARD_SIZE } from 'zss/memory/types'
import { recordspriteeffectrun } from 'zss/perf/renderupdatestats'

import { spriteshouldsnapposition } from './spritesboardsnap'

type SpritesProps = {
  sprites: SPRITE[]
  scale?: number
  withbillboards?: boolean
  limit?: number
  /**
   * Portal view size in CSS/world pixels (mode7 RenderLayer). Billboards size
   * against the FBO (`view * dpr`), not the full canvas viewport.
   */
  viewwidth?: number
  viewheight?: number
}

export function SpriteMeshes({
  sprites,
  scale = 1,
  withbillboards = false,
  limit = BOARD_SIZE,
  viewwidth,
  viewheight,
}: SpritesProps) {
  const { viewport } = useThree()
  const palette = useMedia((state) => state.palettedata)
  const charset = useMedia((state) => state.spritecharsetdata)
  const board = useGadgetClient((state) => state.gadget.board)
  const lastboardref = useRef(board)
  // Board id can update one frame before sprite coords; keep snapping briefly.
  const boardsnapframesref = useRef(0)
  const material = useMemo(
    () =>
      withbillboards ? createBillboardsMaterial() : createSpritesMaterial(),
    [withbillboards],
  )

  const { width: imageWidth = 0, height: imageHeight = 0 } =
    charset?.image ?? {}

  // config material
  useEffect(() => {
    if (!charset) {
      return
    }
    const padwidth = CHAR_WIDTH + 2
    const padheight = CHAR_HEIGHT + 2
    const imageRows = Math.round(imageHeight / padheight)
    material.uniforms.palette.value = palette
    material.uniforms.map.value = charset
    // Point size is in device pixels; scale (e.g. iso 1.25) stacks on canvas dpr.
    material.uniforms.dpr.value = viewport.dpr * scale
    // Billboards: RT is view*dpr (see RenderLayer / EffectComposer). Canvas
    // viewport.height is the full window and made dpr=1 sprites half-size vs tiles.
    if (
      withbillboards &&
      viewwidth !== undefined &&
      viewheight !== undefined &&
      viewwidth > 0 &&
      viewheight > 0
    ) {
      material.uniforms.screenwidth.value = viewwidth * viewport.dpr
      material.uniforms.screenheight.value = viewheight * viewport.dpr
    } else {
      material.uniforms.screenwidth.value = viewport.width
      material.uniforms.screenheight.value = viewport.height
    }
    material.uniforms.rows.value = imageRows - 1
    material.uniforms.step.value.x = padwidth
    material.uniforms.step.value.y = padheight
    material.uniforms.size.value.x = CHAR_WIDTH
    material.uniforms.size.value.y = CHAR_HEIGHT
    material.uniforms.pixel.value.x = 1 / imageWidth
    material.uniforms.pixel.value.y = 1 / imageHeight
    material.uniforms.pointSize.value.x = RUNTIME.DRAW_CHAR_WIDTH()
    material.uniforms.pointSize.value.y = RUNTIME.DRAW_CHAR_HEIGHT()
    material.uniforms.flip.value = false
    material.needsUpdate = true
  }, [
    palette,
    charset,
    material,
    imageWidth,
    imageHeight,
    viewport.width,
    viewport.height,
    viewport.dpr,
    scale,
    withbillboards,
    viewwidth,
    viewheight,
  ])

  const [buffer, setbuffer] = useState<BufferGeometry>()
  const [spritepool, range] = useSpritePool(sprites, limit)

  const visiblearray = useMemo(() => new Uint8Array(limit), [limit])
  const positionarray = useMemo(() => new Float32Array(limit * 3), [limit])
  const lastpositionarray = useMemo(() => new Float32Array(limit * 3), [limit])
  const displayarray = useMemo(() => new Float32Array(limit * 4), [limit])
  const lastcolorarray = useMemo(() => new Float32Array(limit * 2), [limit])
  const lastbgarray = useMemo(() => new Float32Array(limit * 2), [limit])

  const [visible, setvisible] = useState<BufferAttribute>()
  const [position, setposition] = useState<BufferAttribute>()
  const [lastposition, setlastposition] = useState<BufferAttribute>()
  const [display, setdisplay] = useState<BufferAttribute>()
  const [lastcolor, setlastcolor] = useState<BufferAttribute>()
  const [lastbg, setlastbg] = useState<BufferAttribute>()

  useEffect(() => {
    if (
      !ispresent(buffer) ||
      !ispresent(visible) ||
      !ispresent(position) ||
      !ispresent(lastposition) ||
      !ispresent(display) ||
      !ispresent(lastcolor) ||
      !ispresent(lastbg)
    ) {
      return
    }

    const boardchanged = lastboardref.current !== board
    lastboardref.current = board
    if (boardchanged) {
      boardsnapframesref.current = 2
    }
    const boardsnap = boardchanged || boardsnapframesref.current > 0
    if (boardsnapframesref.current > 0) {
      boardsnapframesref.current -= 1
    }

    for (let i = 0; i < spritepool.length; ++i) {
      const sprite = spritepool[i]
      if (sprite.id) {
        // walk lerps; board/teleport snaps (camera edge glide is separate)
        const deltax = sprite.x - position.getX(i)
        const deltay = sprite.y - position.getY(i)
        const firstframe = spriteshouldsnapposition(
          visible.getX(i) === 0,
          boardsnap,
          deltax,
          deltay,
        )
        if (firstframe) {
          position.setXY(i, sprite.x, sprite.y)
          display.setXYZW(
            i,
            sprite.char % CHARS_PER_ROW,
            Math.floor(sprite.char / CHARS_PER_ROW),
            sprite.color,
            sprite.bg,
          )
          // time in the past so shader animDelta is already complete
          lastposition.setXYZ(i, sprite.x, sprite.y, time.value - 10)
          lastcolor.setXY(i, sprite.color, time.value - 10)
          lastbg.setXY(i, sprite.bg, time.value - 10)
          visible.setX(i, 1)
          visible.needsUpdate = true
          position.needsUpdate = true
          display.needsUpdate = true
          lastposition.needsUpdate = true
          lastcolor.needsUpdate = true
          lastbg.needsUpdate = true
        } else {
          if (position.getX(i) !== sprite.x || position.getY(i) !== sprite.y) {
            lastposition.setXYZ(
              i,
              position.getX(i),
              position.getY(i),
              time.value,
            )
            position.setXY(i, sprite.x, sprite.y)
            lastposition.needsUpdate = true
            position.needsUpdate = true
          }
          const ncharu = sprite.char % CHARS_PER_ROW
          const ncharv = Math.floor(sprite.char / CHARS_PER_ROW)
          if (display.getX(i) !== ncharu || display.getY(i) !== ncharv) {
            display.setXY(i, ncharu, ncharv)
            display.needsUpdate = true
          }
          if (display.getZ(i) !== sprite.color) {
            lastcolor.setXY(i, display.getZ(i), time.value)
            display.setZ(i, sprite.color)
            lastcolor.needsUpdate = true
            display.needsUpdate = true
          }
          if (display.getW(i) !== sprite.bg) {
            lastbg.setXY(i, display.getW(i), time.value)
            display.setW(i, sprite.bg)
            lastbg.needsUpdate = true
            display.needsUpdate = true
          }
        }
      } else if (visible.getX(i)) {
        visible.setX(i, 0)
        visible.needsUpdate = true
      }
    }
    recordspriteeffectrun()
    // frustumCulled is false on the <points>, so a precise bounding
    // box/sphere is unnecessary; recomputing every effect is pure overhead.
  }, [
    buffer,
    sprites,
    spritepool,
    range,
    visible,
    position,
    display,
    lastposition,
    lastcolor,
    lastbg,
    board,
  ])

  return (
    <points frustumCulled={false}>
      <bufferGeometry ref={setbuffer}>
        <bufferAttribute
          ref={setvisible}
          attach="attributes-visible"
          name="visible"
          args={[visiblearray, 1]}
        />
        <bufferAttribute
          ref={setposition}
          attach="attributes-position"
          name="position"
          args={[positionarray, 3]}
        />
        <bufferAttribute
          ref={setlastposition}
          attach="attributes-lastposition"
          name="lastpositiona"
          args={[lastpositionarray, 3]}
        />
        <bufferAttribute
          ref={setdisplay}
          attach="attributes-display"
          name="display"
          args={[displayarray, 4]}
        />
        <bufferAttribute
          ref={setlastcolor}
          attach="attributes-lastcolor"
          name="lastcolor"
          args={[lastcolorarray, 2]}
        />
        <bufferAttribute
          ref={setlastbg}
          attach="attributes-lastbg"
          name="lastbg"
          args={[lastbgarray, 2]}
        />
      </bufferGeometry>
      <primitive object={material} attach="material" />
    </points>
  )
}
