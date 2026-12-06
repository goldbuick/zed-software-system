import nipplejs from 'nipplejs'
import { useEffect, useMemo, useRef } from 'react'
import {
  type TOUCHPADS,
  type TOUCHPAD_ZONE,
  useDeviceData,
} from 'zss/gadget/device'
import { modpositive } from 'zss/mapping/number'
import { useShallow } from 'zustand/react/shallow'

import {
  handlestickdirsmerged,
  handlestickmergesreset,
  snapstickdegrees,
} from './stickinputs'

type Manager = ReturnType<typeof nipplejs.create>

type PadLayout = {
  movezone: TOUCHPAD_ZONE
  shootzone: TOUCHPAD_ZONE
  movesize: number
  shootsize: number
  moveposition: { left: string; top: string }
  shootposition: { left: string; top: string }
}

/**
 * Map nipplejs degrees (0=right, 90=up) to stickinputs degrees (0=left, 90=up).
 */
function snapfromnippleangle(degree: number, force: number): number | null {
  if (force < 0.3) {
    return null
  }
  const stickdeg = modpositive(180 - degree, 360)
  return snapstickdegrees(stickdeg)
}

function zonekey(zone: TOUCHPAD_ZONE) {
  return `${zone.left},${zone.top},${zone.width},${zone.height}`
}

function basesizefor(zone: TOUCHPAD_ZONE) {
  return Math.max(24, Math.floor(Math.min(zone.width, zone.height) * 0.7))
}

function buildpadlayout(pads: TOUCHPADS): PadLayout {
  return {
    movezone: pads.move,
    shootzone: pads.shoot,
    movesize: basesizefor(pads.move),
    shootsize: basesizefor(pads.shoot),
    moveposition: { left: '50%', top: '50%' },
    shootposition: { left: '50%', top: '50%' },
  }
}

function layoutkey(layout: PadLayout | null) {
  if (!layout) {
    return ''
  }
  return [
    zonekey(layout.movezone),
    zonekey(layout.shootzone),
    layout.movesize,
    layout.shootsize,
    layout.moveposition.left,
    layout.moveposition.top,
    layout.shootposition.left,
    layout.shootposition.top,
  ].join('|')
}

function createmanager(
  zoneel: HTMLDivElement,
  size: number,
  position: { left: string; top: string },
): Manager {
  return nipplejs.create({
    zone: zoneel,
    mode: 'static',
    position,
    size,
    shape: 'square',
    restOpacity: 0.85,
    // Fallback if CSS misses; cafe/index.css owns .joystick .back/.front.
    color: { front: '#ccc', back: '#2a002a' },
    dynamicPage: true,
  })
}

/**
 * DOM dual touchpads above the WebGL canvas.
 * Play: SHOOT above MOVE (stacked). Editor: MOVE left / SHOOT right.
 * Joystick visuals/input via nipplejs; merge path stays stickinputs.
 */
export function TouchPadOverlay() {
  const { showtouchcontrols, touchpads } = useDeviceData(
    useShallow((state) => ({
      showtouchcontrols: state.showtouchcontrols,
      touchpads: state.touchpads,
    })),
  )

  const layout = useMemo(() => {
    if (!touchpads) {
      return null
    }
    return buildpadlayout(touchpads)
  }, [touchpads])

  const moveref = useRef<HTMLDivElement>(null)
  const shootref = useRef<HTMLDivElement>(null)
  const leftsnap = useRef<number | null>(null)
  const rightsnap = useRef<number | null>(null)
  const leftactive = useRef(false)
  const rightactive = useRef(false)

  const padlayout = layoutkey(layout)

  useEffect(() => {
    const moveel = moveref.current
    const shootel = shootref.current
    if (!showtouchcontrols || !layout || !moveel || !shootel) {
      leftsnap.current = null
      rightsnap.current = null
      leftactive.current = false
      rightactive.current = false
      handlestickmergesreset()
      handlestickdirsmerged(null, null, false)
      return
    }

    handlestickmergesreset()

    // iOS: CSS touch-action alone does not stop hold-to-zoom / pinch when two
    // sticks are down. Block native gestures on the zones (non-passive).
    function blocknative(event: Event) {
      event.preventDefault()
    }
    const touchopts: AddEventListenerOptions = { passive: false }
    moveel.addEventListener('touchstart', blocknative, touchopts)
    shootel.addEventListener('touchstart', blocknative, touchopts)
    moveel.addEventListener('touchmove', blocknative, touchopts)
    shootel.addEventListener('touchmove', blocknative, touchopts)
    window.addEventListener('gesturestart', blocknative, touchopts)
    window.addEventListener('gesturechange', blocknative, touchopts)
    window.addEventListener('gestureend', blocknative, touchopts)

    const movemanager = createmanager(
      moveel,
      layout.movesize,
      layout.moveposition,
    )
    const shootmanager = createmanager(
      shootel,
      layout.shootsize,
      layout.shootposition,
    )

    function applymerged() {
      handlestickdirsmerged(
        leftsnap.current,
        rightsnap.current,
        leftactive.current || rightactive.current,
      )
    }

    movemanager.on('start', () => {
      leftactive.current = true
      applymerged()
    })
    movemanager.on('move', (evt) => {
      leftsnap.current = snapfromnippleangle(
        evt.data.angle.degree,
        evt.data.force,
      )
      applymerged()
    })
    movemanager.on('end', () => {
      leftsnap.current = null
      leftactive.current = false
      applymerged()
    })

    shootmanager.on('start', () => {
      rightactive.current = true
      applymerged()
    })
    shootmanager.on('move', (evt) => {
      rightsnap.current = snapfromnippleangle(
        evt.data.angle.degree,
        evt.data.force,
      )
      applymerged()
    })
    shootmanager.on('end', () => {
      rightsnap.current = null
      rightactive.current = false
      applymerged()
    })

    return () => {
      moveel.removeEventListener('touchstart', blocknative)
      shootel.removeEventListener('touchstart', blocknative)
      moveel.removeEventListener('touchmove', blocknative)
      shootel.removeEventListener('touchmove', blocknative)
      window.removeEventListener('gesturestart', blocknative)
      window.removeEventListener('gesturechange', blocknative)
      window.removeEventListener('gestureend', blocknative)
      movemanager.destroy()
      shootmanager.destroy()
      leftsnap.current = null
      rightsnap.current = null
      leftactive.current = false
      rightactive.current = false
      handlestickmergesreset()
      handlestickdirsmerged(null, null, false)
    }
    // layout object identity changes; padlayout encodes geometry.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- padlayout is the geometry key
  }, [showtouchcontrols, padlayout])

  if (!showtouchcontrols || !layout) {
    return null
  }

  return (
    <>
      <div
        ref={moveref}
        className="touchpad-zone"
        aria-hidden
        data-touchpad="move"
        style={{
          left: layout.movezone.left,
          top: layout.movezone.top,
          width: layout.movezone.width,
          height: layout.movezone.height,
        }}
      />
      <div
        ref={shootref}
        className="touchpad-zone"
        aria-hidden
        data-touchpad="shoot"
        style={{
          left: layout.shootzone.left,
          top: layout.shootzone.top,
          width: layout.shootzone.width,
          height: layout.shootzone.height,
        }}
      />
    </>
  )
}
