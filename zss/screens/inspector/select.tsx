import { ThreeEvent, useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  DoubleSide,
  FrontSide,
  Group,
  Matrix4,
  Mesh,
  Object3D,
  Ray,
  Raycaster,
  SphereGeometry,
  Vector3,
} from 'three'
import { RAYCAST_DEBUG_DOT, RAYCAST_DEBUG_PICKSHEET, RUNTIME } from 'zss/config'
import { registerreadplayer } from 'zss/device/registerplayer'
import { buildboxframe } from 'zss/gadget/boxframe'
import { layersreadcontrol } from 'zss/gadget/data/types'
import {
  useGadgetClient,
  useInspector,
  useTape,
} from 'zss/gadget/data/zustandstores'
import { useDeviceData } from 'zss/gadget/device'
import { StaticDither } from 'zss/gadget/graphics/dither'
import { PillarwMeshes } from 'zss/gadget/graphics/pillarmeshes'
import { Tiles } from 'zss/gadget/graphics/tiles'
import { noraycastmesh } from 'zss/gadget/noraycastmesh'
import { indextopt, pttoindex } from 'zss/mapping/2d'
import { clamp } from 'zss/mapping/number'
import { isnumber, ispresent } from 'zss/mapping/types'
import { BOARD_HEIGHT, BOARD_WIDTH } from 'zss/memory/types'
import { COLOR } from 'zss/words/types'
import { useShallow } from 'zustand/react/shallow'

import {
  createboardpickgeometry,
  createpixelquadgeometry,
} from './boardpickgeometry'
import {
  INSPECTOR_MARK_BLOCK,
  INSPECTOR_MARK_DEPTH_BIAS,
  INSPECTOR_MARK_RING_ALPHA,
  inspectormarkbasez,
  inspectormarkeditlift,
  inspectormarkfillz,
  inspectormarkpartial,
  inspectormarkpickmargin,
  inspectormarkprojectstofloor,
  inspectormarktopz,
  rayplanez,
  solidmarkchars,
} from './inspectormark'
import {
  commitinspectorinspect,
  parkinspectorselection,
  ptininspectrect,
} from './inspectselection'

const point = new Vector3()
const localorigin = new Vector3()
const localdir = new Vector3()
const invmatrix = new Matrix4()

/** Write the ray's floor hit into `point`, in the pick mesh's local space. */
function projectraytofloor(mesh: Object3D, ray: Ray, floorz: number): boolean {
  mesh.updateWorldMatrix(true, false)
  invmatrix.copy(mesh.matrixWorld).invert()
  localorigin.copy(ray.origin).applyMatrix4(invmatrix)
  localdir.copy(ray.direction).transformDirection(invmatrix)
  const hit = rayplanez(
    localorigin.x,
    localorigin.y,
    localorigin.z,
    localdir.x,
    localdir.y,
    localdir.z,
    floorz,
  )
  if (!hit) {
    return false
  }
  point.set(hit.x, hit.y, floorz)
  return true
}

/** Wireframe pick sheet + selection quad colors when `ZSS_DEBUG_RAYCAST_PICKSHEET` is on. */
const selectionmeshdebug = RAYCAST_DEBUG_PICKSHEET

const HOVER_PILLAR = {
  char: [INSPECTOR_MARK_BLOCK],
  color: [COLOR.BLGREEN],
  bg: [COLOR.BLGREEN],
}
const SELECTION_DITHER_OUTER_ALPHA = 0.25
const SELECTION_DITHER_INNER_ALPHA = 0.3
/**
 * After the board corner damp (useFrame priority 0) and before the portal
 * EffectComposer draws the FBO (priority 1). A still mouse does not emit
 * pointermove while that corner slides, so the hover cell is recomputed here.
 */
const HOVER_REFRESH_PRIORITY = 0.5

const hoverraycaster = new Raycaster()

/** Pick → VM tile indices (board local space; +Y down like tile geometry). */
function coordstileorigin(pickw: number, pickh: number) {
  const cw = RUNTIME.DRAW_CHAR_WIDTH()
  const ch = RUNTIME.DRAW_CHAR_HEIGHT()
  const px = Math.floor(point.x / cw)
  const py = Math.floor(point.y / ch)
  return {
    x: clamp(px, 0, pickw - 1),
    y: clamp(py, 0, pickh - 1),
  }
}

function inspectorhit(e: ThreeEvent<PointerEvent>) {
  if (e.intersections.length === 0) {
    return undefined
  }
  // Only the pick plane uses board-local coords for tile math; falling back to
  // `intersections[0]` can pick a tile mesh and corrupt local (x,y) vs the grid.
  return e.intersections.find((i) => i.object.userData?.inspectpick === true)
}

export function InspectorSelect({ stackz = 0 }: { stackz?: number }) {
  const [debughit, setdebughit] = useState<{ x: number; y: number } | null>(
    null,
  )
  /** Tile under cursor (snapped) for hover glyph. */
  const [hovertile, sethovertile] = useState<{ x: number; y: number } | null>(
    null,
  )
  const inspector = useTape((state) => state.inspector)
  const showtouchcontrols = useDeviceData((state) => state.showtouchcontrols)
  const gadgetlayers = useGadgetClient((s) => s.gadget.layers)
  const editboard = useGadgetClient((s) => s.gadget.editboard)
  const layerslength = useGadgetClient((s) => s.gadget.layers?.length ?? 0)
  const control = useMemo(
    () => layersreadcontrol(gadgetlayers ?? []),
    [gadgetlayers],
  )
  const markgraphics = editboard === 'under' ? 'flat' : control.graphics
  const pickw = control.width > 0 ? control.width : BOARD_WIDTH
  const pickh = control.height > 0 ? control.height : BOARD_HEIGHT
  const pickgeo = useMemo(
    () =>
      createboardpickgeometry(
        pickw,
        pickh,
        inspectormarkpickmargin(control.graphics, stackz),
      ),
    [pickw, pickh, control.graphics, stackz],
  )
  useEffect(() => {
    return () => {
      pickgeo.dispose()
    }
  }, [pickgeo])

  const pickmeshref = useRef<Mesh>(null)
  const hovergroupref = useRef<Group>(null)
  const hoverrayref = useRef<Ray | null>(null)
  const metricsref = useRef({
    pickw,
    pickh,
    cw: 0,
    ch: 0,
    hoverz: 2,
    projectfloor: false,
    floorz: 0,
  })

  const [cursor, select] = useInspector(
    useShallow((state) => [state.cursor, state.select]),
  )
  const cursorpt = indextopt(cursor ?? 0, pickw)
  const selectpt = indextopt(select ?? cursor ?? 0, pickw)

  const selectstart = {
    x: Math.min(cursorpt.x, selectpt.x),
    y: Math.min(cursorpt.y, selectpt.y),
  }
  const selectend = {
    x: Math.max(cursorpt.x, selectpt.x),
    y: Math.max(cursorpt.y, selectpt.y),
  }
  const selectwidth = selectend.x - selectstart.x + 1
  const selectheight = selectend.y - selectstart.y + 1
  const selectionborder = useMemo(
    () => buildboxframe(selectwidth, selectheight, COLOR.BLGREEN),
    [selectwidth, selectheight],
  )

  // Highlight meshes align to the same tile grid as `coordstileorigin` (row r → y ∈ [r*ch,(r+1)*ch)).
  const rectorigin = selectstart

  const markpartial = inspectormarkpartial(markgraphics)
  const editlift = inspectormarkeditlift(
    control.graphics,
    editboard,
    layerslength,
  )
  const markbasez = inspectormarkbasez(markgraphics, stackz) + editlift
  const marktopz = inspectormarktopz(markgraphics, stackz) + editlift
  const markfillz = inspectormarkfillz(markgraphics, stackz) + editlift
  const selectionvolume = useMemo(
    () => ({
      char: solidmarkchars(selectionborder.char),
      color: selectionborder.color,
      bg: selectionborder.color,
    }),
    [selectionborder],
  )

  const cw = RUNTIME.DRAW_CHAR_WIDTH()
  const ch = RUNTIME.DRAW_CHAR_HEIGHT()
  metricsref.current = {
    pickw,
    pickh,
    cw,
    ch,
    hoverz: markbasez,
    projectfloor: inspectormarkprojectstofloor(markgraphics),
    floorz: markbasez,
  }
  const debugdotradius = useMemo(() => Math.min(cw, ch) * 0.25, [cw, ch])
  const debugdotgeo = useMemo(
    () => new SphereGeometry(debugdotradius, 12, 12),
    [debugdotradius],
  )
  useEffect(() => {
    return () => {
      debugdotgeo.dispose()
    }
  }, [debugdotgeo])

  const selouterwpx = selectwidth * cw
  const selouterhpx = selectheight * ch
  const selinnerwpx = Math.max(0.001, selectwidth - 0.5) * cw
  const selinnerhpx = Math.max(0.001, selectheight - 0.5) * ch
  const seloutergeo = useMemo(() => {
    if (!selectionmeshdebug) {
      return undefined
    }
    return createpixelquadgeometry(selouterwpx, selouterhpx)
  }, [selouterwpx, selouterhpx])
  const selinnergeo = useMemo(() => {
    if (!selectionmeshdebug) {
      return undefined
    }
    return createpixelquadgeometry(selinnerwpx, selinnerhpx)
  }, [selinnerwpx, selinnerhpx])
  useEffect(() => {
    return () => {
      seloutergeo?.dispose()
      selinnergeo?.dispose()
    }
  }, [seloutergeo, selinnergeo])

  function commitinspect() {
    commitinspectorinspect(registerreadplayer())
  }

  function enddrag() {
    if (showtouchcontrols) {
      parkinspectorselection()
      return
    }
    commitinspect()
  }

  function clearhoveronly() {
    hoverrayref.current = null
    if (RAYCAST_DEBUG_DOT) {
      setdebughit(null)
    }
    sethovertile(null)
  }

  function pointerleave() {
    clearhoveronly()
    if (showtouchcontrols) {
      return
    }
    commitinspect()
  }

  function storehoverray(ray: Ray) {
    hoverrayref.current = ray.clone()
  }

  function commithovercell(trackselect: boolean) {
    const metrics = metricsref.current
    const pt = coordstileorigin(metrics.pickw, metrics.pickh)
    const group = hovergroupref.current
    if (group) {
      group.visible = true
      group.position.set(pt.x * metrics.cw, pt.y * metrics.ch, metrics.hoverz)
    }
    sethovertile((prev) =>
      prev?.x === pt.x && prev?.y === pt.y ? prev : { x: pt.x, y: pt.y },
    )
    if (trackselect && ispresent(useInspector.getState().cursor)) {
      const next = pttoindex(pt, metrics.pickw)
      if (useInspector.getState().select !== next) {
        useInspector.setState({ select: next })
      }
    }
  }

  function clearhovertile() {
    const group = hovergroupref.current
    if (group) {
      group.visible = false
    }
    sethovertile((prev) => (prev === null ? prev : null))
  }

  function applypickpoint(object: Object3D, ray: Ray, hitpoint: Vector3) {
    const metrics = metricsref.current
    if (
      metrics.projectfloor &&
      projectraytofloor(object, ray, metrics.floorz)
    ) {
      return
    }
    object.worldToLocal(point.copy(hitpoint))
  }

  useFrame(() => {
    const mesh = pickmeshref.current
    const ray = hoverrayref.current
    if (!mesh || !ray) {
      return
    }
    mesh.updateWorldMatrix(true, false)
    hoverraycaster.ray.copy(ray)
    const hit = hoverraycaster
      .intersectObject(mesh, false)
      .find((item) => item.object.userData?.inspectpick === true)
    if (!hit) {
      if (RAYCAST_DEBUG_DOT) {
        setdebughit(null)
      }
      clearhovertile()
      return
    }
    applypickpoint(mesh, ray, hit.point)
    if (RAYCAST_DEBUG_DOT) {
      const x = point.x
      const y = point.y
      setdebughit((prev) => (prev?.x === x && prev?.y === y ? prev : { x, y }))
    }
    commithovercell(true)
  }, HOVER_REFRESH_PRIORITY)

  return (
    <>
      {inspector && (
        <mesh
          ref={pickmeshref}
          position={[0, 0, 0]}
          geometry={pickgeo}
          renderOrder={selectionmeshdebug ? 50 : 0}
          userData={{
            inspectpick: true,
            blocking: false,
            cursor: 'pointer',
          }}
          onPointerDown={(e: ThreeEvent<PointerEvent>) => {
            const hit = inspectorhit(e)
            if (!hit) {
              return
            }
            storehoverray(e.ray)
            applypickpoint(hit.object, e.ray, hit.point)
            if (RAYCAST_DEBUG_DOT) {
              setdebughit({ x: point.x, y: point.y })
            }
            const pt = coordstileorigin(pickw, pickh)
            sethovertile({ x: pt.x, y: pt.y })
            if (
              showtouchcontrols &&
              isnumber(useInspector.getState().cursor) &&
              ptininspectrect(pt.x, pt.y, pickw)
            ) {
              commitinspect()
              return
            }
            useInspector.setState(() => ({
              cursor: pttoindex(pt, pickw),
              select: undefined,
              parked: false,
            }))
          }}
          onPointerMove={(e: ThreeEvent<PointerEvent>) => {
            const hit = inspectorhit(e)
            if (hit) {
              storehoverray(e.ray)
              applypickpoint(hit.object, e.ray, hit.point)
              if (RAYCAST_DEBUG_DOT) {
                setdebughit({ x: point.x, y: point.y })
              }
              commithovercell(true)
            } else {
              hoverrayref.current = null
              if (RAYCAST_DEBUG_DOT) {
                setdebughit(null)
              }
              clearhovertile()
            }
          }}
          onPointerUp={enddrag}
          onPointerOut={pointerleave}
          onPointerCancel={showtouchcontrols ? clearhoveronly : pointerleave}
        >
          <meshBasicMaterial
            transparent
            /* Wireframe-only lines at ~0.12 opacity are nearly invisible; use higher alpha for edges. */
            opacity={selectionmeshdebug ? 0.55 : 0}
            depthWrite={false}
            depthTest={!selectionmeshdebug}
            side={selectionmeshdebug ? DoubleSide : FrontSide}
            polygonOffset={selectionmeshdebug}
            polygonOffsetFactor={-2}
            polygonOffsetUnits={-2}
            visible
            color={selectionmeshdebug ? '#ffcc00' : 'black'}
            wireframe={selectionmeshdebug}
          />
          {RAYCAST_DEBUG_DOT && debughit && (
            <mesh
              position={[debughit.x, debughit.y, 0.03]}
              geometry={debugdotgeo}
              raycast={noraycastmesh}
              renderOrder={51}
            >
              <meshBasicMaterial
                color="#ff00ff"
                depthWrite={false}
                depthTest={false}
              />
            </mesh>
          )}
        </mesh>
      )}
      {inspector && hovertile && (
        <group
          ref={hovergroupref}
          position={[hovertile.x * cw, hovertile.y * ch, markbasez]}
        >
          <PillarwMeshes
            width={1}
            char={HOVER_PILLAR.char}
            color={HOVER_PILLAR.color}
            bg={HOVER_PILLAR.bg}
            partial={markpartial}
            scaleuv={false}
            ditheralpha={INSPECTOR_MARK_RING_ALPHA}
            limit={1}
            skipraycast
          />
          <group position-z={marktopz - markbasez}>
            <Tiles
              width={1}
              height={1}
              char={HOVER_PILLAR.char}
              color={HOVER_PILLAR.color}
              bg={HOVER_PILLAR.bg}
              skipraycast
              depthbias={INSPECTOR_MARK_DEPTH_BIAS * 2}
              ditheralpha={INSPECTOR_MARK_RING_ALPHA}
            />
          </group>
        </group>
      )}
      {ispresent(cursor) &&
        (selectionmeshdebug && selinnergeo && seloutergeo ? (
          <>
            <mesh
              raycast={noraycastmesh}
              position={[
                (rectorigin.x + 0.25) * cw,
                (rectorigin.y + 0.25) * ch,
                1,
              ]}
              geometry={selinnergeo}
            >
              <meshBasicMaterial
                color="#ff00aa"
                opacity={0.5}
                transparent
                depthWrite={false}
              />
            </mesh>
            <mesh
              raycast={noraycastmesh}
              position={[rectorigin.x * cw, rectorigin.y * ch, 2]}
              geometry={seloutergeo}
            >
              <meshBasicMaterial
                color="#00ffcc"
                opacity={0.45}
                transparent
                depthWrite={false}
                wireframe
              />
            </mesh>
          </>
        ) : (
          <>
            <group position={[rectorigin.x * cw, rectorigin.y * ch, markfillz]}>
              <StaticDither
                width={selectwidth}
                height={selectheight}
                alpha={SELECTION_DITHER_OUTER_ALPHA}
                color="white"
                raycast={noraycastmesh}
                depthbias={INSPECTOR_MARK_DEPTH_BIAS / 2}
              />
            </group>
            <group
              position={[
                (rectorigin.x + 0.25) * cw,
                (rectorigin.y + 0.25) * ch,
                markfillz + 0.05,
              ]}
              scale={[
                (selectwidth - 0.5) / selectwidth,
                (selectheight - 0.5) / selectheight,
                1,
              ]}
            >
              <StaticDither
                width={selectwidth}
                height={selectheight}
                alpha={SELECTION_DITHER_INNER_ALPHA}
                color="black"
                raycast={noraycastmesh}
                depthbias={INSPECTOR_MARK_DEPTH_BIAS}
              />
            </group>
            <group position={[rectorigin.x * cw, rectorigin.y * ch, markbasez]}>
              <PillarwMeshes
                width={selectwidth}
                char={selectionvolume.char}
                color={selectionvolume.color}
                bg={selectionvolume.bg}
                partial={markpartial}
                scaleuv={false}
                ditheralpha={INSPECTOR_MARK_RING_ALPHA}
                limit={selectionvolume.char.length}
                skipraycast
              />
              <group position-z={marktopz - markbasez}>
                <Tiles
                  width={selectwidth}
                  height={selectheight}
                  char={selectionvolume.char}
                  color={selectionvolume.color}
                  bg={selectionvolume.bg}
                  skipraycast
                  depthbias={INSPECTOR_MARK_DEPTH_BIAS * 2}
                  ditheralpha={INSPECTOR_MARK_RING_ALPHA}
                />
              </group>
            </group>
          </>
        ))}
    </>
  )
}
