import {
  type FocusUserData,
  FOCUS_ANIM_RATE,
  FOCUS_SNAP_DISTANCE,
  isfocuspanphase,
  liveboardworldoffset,
  readboardgrid,
  readgridbias,
  stepfocuswithboardtransition,
  worldcellfromlocal,
} from 'zss/gadget/graphics/camerafocus'
import type { CACHED_BOARD_LAYERS } from 'zss/gadget/data/zustandstores'
import { buildexitpreviewgroups } from 'zss/gadget/graphics/exitpreviewgroups'
import {
  biasfrompendingboardchange,
  PANVIEW_IDLE,
  readboardgridforrender,
  resolvepanviewforrender,
  setdofplayerworld,
} from 'zss/gadget/graphics/panviewsync'
import {
  tickerboardcelllocal,
  tickerprojectlocaltoscreentile,
} from 'zss/gadget/graphics/tickeranchors'
import { createtiles, type LAYER } from 'zss/gadget/data/types'
import { markboardfaderesetorigin } from 'zss/gadget/fx/boardfade'
import { BOARD_HEIGHT, BOARD_WIDTH } from 'zss/memory/types'
import { Group, OrthographicCamera, Vector3 } from 'three'

describe('global board space camerafocus', () => {
  it('bumps boardgridx on east exit and keeps focus continuous', () => {
    const userdata: FocusUserData = {
      focusx: BOARD_WIDTH - 1,
      focusy: 10,
      lfocusx: BOARD_WIDTH - 1,
      lfocusy: 10,
      focussmooth: FOCUS_ANIM_RATE,
      currentboard: 'board-a',
      boardgridx: 0,
      boardgridy: 0,
    }
    const cornersnap = stepfocuswithboardtransition(
      userdata,
      { focusx: 0, focusy: 10 },
      'board-b',
      0,
      10,
      0.016,
    )
    expect(cornersnap).toBe(false)
    expect(isfocuspanphase(userdata)).toBe(true)
    expect(readboardgrid(userdata)).toEqual({ x: 1, y: 0 })
    expect(readgridbias(userdata)).toEqual({ dx: 1, dy: 0 })
    // Focus stays near prior world cell (no -BOARD remap)
    expect(userdata.focusx).toBeGreaterThan(BOARD_WIDTH - 2)
    expect(userdata.focusx).toBeLessThan(BOARD_WIDTH)
    expect(userdata.pantargetx).toBe(BOARD_WIDTH)
    expect(userdata.focussmooth).toBeGreaterThan(1)
  })

  it('snapfocus east exit stays a one-cell glide', () => {
    const userdata: FocusUserData = {
      focusx: BOARD_WIDTH - 1,
      focusy: 10,
      lfocusx: BOARD_WIDTH - 1,
      lfocusy: 10,
      focussmooth: FOCUS_ANIM_RATE,
      currentboard: 'board-a',
      boardgridx: 0,
      boardgridy: 0,
    }
    stepfocuswithboardtransition(
      userdata,
      { focusx: 0, focusy: 10 },
      'board-b',
      0,
      10,
      0.016,
      true,
    )
    expect(isfocuspanphase(userdata)).toBe(true)
    expect(readboardgrid(userdata)).toEqual({ x: 1, y: 0 })
    expect(readgridbias(userdata)).toEqual({ dx: 1, dy: 0 })
    expect(userdata.focusx).toBeGreaterThan(BOARD_WIDTH - 2)
    expect(userdata.focusx).toBeLessThan(BOARD_WIDTH)
    expect(userdata.pantargetx).toBe(BOARD_WIDTH)
  })

  it('snapfocus glides a world jump of FOCUS_SNAP_DISTANCE', () => {
    const userdata: FocusUserData = {
      focusx: 0,
      focusy: 10,
      lfocusx: 0,
      lfocusy: 10,
      focussmooth: FOCUS_ANIM_RATE,
      currentboard: 'board-a',
      boardgridx: 0,
      boardgridy: 0,
    }
    stepfocuswithboardtransition(
      userdata,
      { focusx: FOCUS_SNAP_DISTANCE, focusy: 10 },
      'board-a',
      FOCUS_SNAP_DISTANCE,
      10,
      0.016,
      true,
    )
    expect(isfocuspanphase(userdata)).toBe(false)
    expect(userdata.focusx).toBeGreaterThan(0)
    expect(userdata.focusx).toBeLessThan(FOCUS_SNAP_DISTANCE)
  })

  it('snapfocus snaps a world jump farther than FOCUS_SNAP_DISTANCE', () => {
    const target = FOCUS_SNAP_DISTANCE + 1
    const userdata: FocusUserData = {
      focusx: 0,
      focusy: 10,
      lfocusx: 0,
      lfocusy: 10,
      focussmooth: FOCUS_ANIM_RATE,
      currentboard: 'board-a',
      boardgridx: 0,
      boardgridy: 0,
    }
    stepfocuswithboardtransition(
      userdata,
      { focusx: target, focusy: 10 },
      'board-a',
      target,
      10,
      0.016,
      true,
    )
    expect(isfocuspanphase(userdata)).toBe(false)
    expect(userdata.focusx).toBe(target)
    expect(userdata.focusy).toBe(10)
  })

  it('settle clears panphase only -- focus stays in world space', () => {
    const userdata: FocusUserData = {
      focusx: BOARD_WIDTH - 1,
      focusy: 10,
      lfocusx: BOARD_WIDTH - 1,
      lfocusy: 10,
      focussmooth: FOCUS_ANIM_RATE,
      currentboard: 'board-a',
      boardgridx: 0,
      boardgridy: 0,
    }
    stepfocuswithboardtransition(
      userdata,
      { focusx: 0, focusy: 10 },
      'board-b',
      0,
      10,
      0.016,
    )
    userdata.focusx = userdata.pantargetx
    userdata.focusy = userdata.pantargety
    userdata.focussmooth = FOCUS_ANIM_RATE
    stepfocuswithboardtransition(
      userdata,
      { focusx: 0, focusy: 10 },
      'board-b',
      0,
      10,
      0.016,
    )
    expect(isfocuspanphase(userdata)).toBe(false)
    expect(readgridbias(userdata)).toEqual({ dx: 0, dy: 0 })
    expect(readboardgrid(userdata)).toEqual({ x: 1, y: 0 })
    // No remap: focus remains at world pantarget
    expect(userdata.focusx).toBe(BOARD_WIDTH)
  })

  it('keeps grid and teleports focus to world cell on non-edge board change', () => {
    const userdata: FocusUserData = {
      focusx: BOARD_WIDTH + 5,
      focusy: 10,
      lfocusx: 20,
      lfocusy: 10,
      focussmooth: FOCUS_ANIM_RATE,
      currentboard: 'board-a',
      boardgridx: 2,
      boardgridy: 1,
    }
    stepfocuswithboardtransition(
      userdata,
      { focusx: 5, focusy: 10 },
      'board-b',
      5,
      10,
      0.016,
    )
    expect(isfocuspanphase(userdata)).toBe(false)
    expect(readboardgrid(userdata)).toEqual({ x: 2, y: 1 })
    const world = worldcellfromlocal(2, 1, 5, 10)
    expect(userdata.focusx).toBe(world.x)
    expect(userdata.focusy).toBe(world.y)
  })

  it('east exit freezes lagged focusy (no diagonal toward control Y)', () => {
    const laggedy = 9.2
    const userdata: FocusUserData = {
      focusx: BOARD_WIDTH - 1,
      focusy: laggedy,
      lfocusx: BOARD_WIDTH - 1,
      lfocusy: 10,
      focussmooth: FOCUS_ANIM_RATE,
      currentboard: 'board-a',
      boardgridx: 0,
      boardgridy: 0,
    }
    stepfocuswithboardtransition(
      userdata,
      { focusx: 0, focusy: 10 },
      'board-b',
      0,
      10,
      0.016,
    )
    expect(isfocuspanphase(userdata)).toBe(true)
    expect(userdata.pantargety).toBe(laggedy)
    expect(userdata.pantargetx).toBe(BOARD_WIDTH)
    for (let i = 0; i < 8; ++i) {
      stepfocuswithboardtransition(
        userdata,
        { focusx: 0, focusy: 10 },
        'board-b',
        0,
        10,
        0.016,
      )
    }
    expect(userdata.focusy).toBe(laggedy)
    expect(userdata.focusx).toBeGreaterThan(BOARD_WIDTH - 1)
  })

  it('north exit freezes lagged focusx and bumps boardgridy', () => {
    const laggedx = 4.3
    const userdata: FocusUserData = {
      focusx: laggedx,
      focusy: 0,
      lfocusx: 5,
      lfocusy: 0,
      focussmooth: FOCUS_ANIM_RATE,
      currentboard: 'board-a',
      boardgridx: 0,
      boardgridy: 0,
    }
    stepfocuswithboardtransition(
      userdata,
      { focusx: 5, focusy: BOARD_HEIGHT - 1 },
      'board-n',
      5,
      BOARD_HEIGHT - 1,
      0.016,
    )
    expect(isfocuspanphase(userdata)).toBe(true)
    expect(readboardgrid(userdata)).toEqual({ x: 0, y: -1 })
    expect(userdata.pantargetx).toBe(laggedx)
    expect(readgridbias(userdata)).toEqual({ dx: 0, dy: -1 })
    for (let i = 0; i < 8; ++i) {
      stepfocuswithboardtransition(
        userdata,
        { focusx: 5, focusy: BOARD_HEIGHT - 1 },
        'board-n',
        5,
        BOARD_HEIGHT - 1,
        0.016,
      )
    }
    expect(userdata.focusx).toBe(laggedx)
  })

  it('worldcellfromlocal and liveboardworldoffset match grid slots', () => {
    expect(worldcellfromlocal(2, -1, 3, 4)).toEqual({
      x: 2 * BOARD_WIDTH + 3,
      y: -1 * BOARD_HEIGHT + 4,
    })
    const userdata: FocusUserData = { boardgridx: 1, boardgridy: 0 }
    expect(liveboardworldoffset(userdata, 8, 14)).toEqual({
      x: BOARD_WIDTH * 8,
      y: 0,
    })
  })
})

describe('panviewsync coherence', () => {
  const snap = {
    board: 'c',
    exiteast: 'e',
    exitwest: 'w',
    exitnorth: 'n',
    exitsouth: 's',
    exiteast2: 'ee',
    exitwest2: 'ww',
    exitnorth2: 'nn',
    exitsouth2: 'ss',
    exitne: '',
    exitnw: '',
    exitse: '',
    exitsw: '',
  }

  it('infers east bias when gadget board advances before useFrame pan', () => {
    const userdata: FocusUserData = {
      currentboard: 'c',
      exitsnap: snap,
      panphase: false,
    }
    expect(biasfrompendingboardchange(snap, 'e', userdata)).toEqual({
      dx: 1,
      dy: 0,
    })
  })

  it('does not infer pending bias for non-cardinal board change', () => {
    const userdata: FocusUserData = {
      currentboard: 'c',
      exitsnap: snap,
      panphase: false,
    }
    expect(biasfrompendingboardchange(snap, 'other', userdata)).toBeNull()
  })

  it('keeps committed panview after settle clears userdata (no void frame)', () => {
    const userdata: FocusUserData = {
      currentboard: 'e',
      exitsnap: snap,
      panphase: false,
      gridbiasdx: 0,
      gridbiasdy: 0,
    }
    const committed = {
      panphase: true,
      biasdx: 1 as const,
      biasdy: 0 as const,
    }
    expect(resolvepanviewforrender(committed, userdata, 'e')).toEqual(
      committed,
    )
  })

  it('uses pending bias on board-change render before panphase starts', () => {
    const userdata: FocusUserData = {
      currentboard: 'c',
      exitsnap: snap,
      panphase: false,
    }
    expect(resolvepanviewforrender(PANVIEW_IDLE, userdata, 'e')).toEqual({
      panphase: true,
      biasdx: 1,
      biasdy: 0,
    })
  })

  it('pending board change advances render grid before useFrame bump', () => {
    const userdata: FocusUserData = {
      currentboard: 'c',
      exitsnap: snap,
      panphase: false,
      boardgridx: 0,
      boardgridy: 0,
    }
    expect(readboardgridforrender(userdata, 'e')).toEqual({ x: 1, y: 0 })
  })

  it('setdofplayerworld transforms local cell through liveboard offset', () => {
    const live = new Group()
    live.position.set(BOARD_WIDTH * 8, 0, 0)
    live.updateMatrixWorld(true)
    const out = new Vector3()
    expect(setdofplayerworld(out, live, 0, 0, 8, 14, 5)).toBe(true)
    expect(out.x).toBeCloseTo(BOARD_WIDTH * 8 + 4)
    expect(out.y).toBeCloseTo(7)
    expect(out.z).toBeCloseTo(5)
    expect(setdofplayerworld(out, null, 0, 0, 8, 14, 0)).toBe(false)
  })

  it('ticker projection uses liveboard offset like sprites', () => {
    const drawwidth = 8
    const drawheight = 14
    const cols = 60
    const rows = 25
    const camera = new OrthographicCamera(-1000, 1000, 1000, -1000, 0.1, 2000)
    camera.position.set(0, 0, 1000)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld(true)

    const corner = new Group()
    const live = new Group()
    live.position.set(BOARD_WIDTH * drawwidth, 0, 0)
    corner.add(live)
    corner.updateMatrixWorld(true)

    const local = tickerboardcelllocal(0, 0, 0, drawwidth, drawheight)
    const viaoffset = tickerprojectlocaltoscreentile(
      live,
      camera,
      local.clone(),
      cols,
      rows,
    )
    const viaunoffset = tickerprojectlocaltoscreentile(
      corner,
      camera,
      local.clone(),
      cols,
      rows,
    )
    expect(viaoffset.sx).not.toBeCloseTo(viaunoffset.sx)
  })

  it('prefers active userdata pan over idle committed during enter', () => {
    const userdata: FocusUserData = {
      currentboard: 'e',
      exitsnap: snap,
      panphase: true,
      gridbiasdx: 1,
      gridbiasdy: 0,
    }
    expect(resolvepanviewforrender(PANVIEW_IDLE, userdata, 'e')).toEqual({
      panphase: true,
      biasdx: 1,
      biasdy: 0,
    })
  })
})

describe('buildexitpreviewgroups world slots', () => {
  const emptycache = new Map<string, CACHED_BOARD_LAYERS>()
  const drawwidth = 1
  const drawheight = 1

  function gadgetbase() {
    return {
      exiteast: 'e',
      exitwest: 'w',
      exitnorth: 'n',
      exitsouth: 's',
      exiteast2: 'ee',
      exitwest2: 'ww',
      exitnorth2: 'nn',
      exitsouth2: 'ss',
      exitne: '',
      exitnw: '',
      exitse: '',
      exitsw: '',
      under: [] as LAYER[],
    }
  }

  it('places neighbors relative to boardgridx', () => {
    const groups = buildexitpreviewgroups(
      gadgetbase(),
      emptycache,
      drawwidth,
      drawheight,
      { boardgridx: 1, boardgridy: 0 },
    )
    const e = groups.find((g) => g.key === 'e')
    const w = groups.find((g) => g.key === 'w')
    expect(e?.position[0]).toBe(2 * BOARD_WIDTH * drawwidth)
    expect(w?.position[0]).toBe(0)
  })

  it('places e2 at gx+2 only while panphase', () => {
    const steady = buildexitpreviewgroups(
      gadgetbase(),
      emptycache,
      drawwidth,
      drawheight,
      { boardgridx: 1, boardgridy: 0, bias: { dx: 1, dy: 0 } },
    )
    expect(steady.find((g) => g.key === 'e2')).toBeUndefined()

    const panning = buildexitpreviewgroups(
      gadgetbase(),
      emptycache,
      drawwidth,
      drawheight,
      {
        boardgridx: 1,
        boardgridy: 0,
        bias: { dx: 1, dy: 0 },
        panphase: true,
      },
    )
    const e2 = panning.find((g) => g.key === 'e2')
    expect(e2?.position[0]).toBe(3 * BOARD_WIDTH * drawwidth)
  })

  it('retains departure trail during panphase until settle', () => {
    const snap = {
      board: 'a',
      exiteast: 'b',
      exitwest: 'trail-w',
      exitnorth: 'trail-n',
      exitsouth: 'trail-s',
      exiteast2: '',
      exitwest2: '',
      exitnorth2: '',
      exitsouth2: '',
      exitne: '',
      exitnw: '',
      exitse: '',
      exitsw: '',
    }
    const panning = buildexitpreviewgroups(
      gadgetbase(),
      emptycache,
      drawwidth,
      drawheight,
      {
        boardgridx: 1,
        boardgridy: 0,
        bias: { dx: 1, dy: 0 },
        panphase: true,
        exitsnap: snap,
      },
    )
    // Departure west at gx-2 (depart origin 0, west -1)
    const trail = panning.find((g) => g.position[0] === -BOARD_WIDTH * drawwidth)
    expect(trail).toBeDefined()
    expect(trail?.key).toBe('dw')
    expect(panning.find((g) => g.key === 'e2')?.position[0]).toBe(
      3 * BOARD_WIDTH * drawwidth,
    )

    const settled = buildexitpreviewgroups(
      gadgetbase(),
      emptycache,
      drawwidth,
      drawheight,
      {
        boardgridx: 1,
        boardgridy: 0,
        bias: { dx: 0, dy: 0 },
        panphase: false,
        exitsnap: snap,
      },
    )
    expect(
      settled.find((g) => g.position[0] === -BOARD_WIDTH * drawwidth),
    ).toBeUndefined()
    expect(settled.find((g) => g.key === 'e2')).toBeUndefined()
  })

  it('draws every neighbor over board, including corners', () => {
    const mid = createtiles('p', 0, BOARD_WIDTH, BOARD_HEIGHT)
    mid.id = 'mid'
    const over = createtiles('p', 1, BOARD_WIDTH, BOARD_HEIGHT)
    over.id = 'over'
    const cache = new Map<string, CACHED_BOARD_LAYERS>([
      ['e', { layers: [mid], over: [over] }],
      ['corner', { layers: [mid], over: [over] }],
    ])
    const groups = buildexitpreviewgroups(
      { ...gadgetbase(), exitne: 'corner' },
      cache,
      drawwidth,
      drawheight,
      { boardgridx: 0, boardgridy: 0 },
    )
    const east = groups.find((g) => g.key === 'e')
    expect(east?.preview.layers.map((layer) => layer.id)).toEqual([
      'mid',
      'over',
    ])
    expect(east?.preview.overstart).toBe(1)
    const corner = groups.find((g) => g.key === 'ne')
    expect(corner?.preview.layers.map((layer) => layer.id)).toEqual([
      'mid',
      'over',
    ])
    expect(corner?.preview.overstart).toBe(1)
  })
})

describe('boundary coord evidence (global board space)', () => {
  it('BC2: edge cross bumps grid without focus remap', () => {
    const userdata: FocusUserData = {
      focusx: BOARD_WIDTH - 1,
      focusy: 10,
      lfocusx: BOARD_WIDTH - 1,
      lfocusy: 10,
      focussmooth: 0.05,
      currentboard: 'board-a',
      boardgridx: 0,
      boardgridy: 0,
    }
    const snapped = stepfocuswithboardtransition(
      userdata,
      { focusx: 0, focusy: 10 },
      'board-b',
      0,
      10,
      0.016,
    )
    expect(snapped).toBe(false)
    expect(userdata.panphase).toBe(true)
    expect(userdata.boardgridx).toBe(1)
    expect(userdata.focusx).toBeGreaterThan(BOARD_WIDTH - 2)
    expect(userdata.focusx).toBeLessThan(BOARD_WIDTH)
  })

  it('BC2: non-edge board change does not start panphase', () => {
    const userdata: FocusUserData = {
      focusx: 20,
      focusy: 10,
      lfocusx: 20,
      lfocusy: 10,
      focussmooth: 0.05,
      currentboard: 'board-a',
      boardgridx: 0,
      boardgridy: 0,
    }
    const snapped = stepfocuswithboardtransition(
      userdata,
      { focusx: 5, focusy: 10 },
      'board-b',
      5,
      10,
      0.016,
    )
    expect(snapped).toBe(false)
    expect(userdata.panphase).toBeFalsy()
  })

  it('keeps BOARD_HEIGHT edge detection for north/south', () => {
    const userdata: FocusUserData = {
      focusx: 5,
      focusy: 0,
      lfocusx: 5,
      lfocusy: 0,
      focussmooth: 0.05,
      currentboard: 'board-a',
      boardgridx: 0,
      boardgridy: 0,
    }
    stepfocuswithboardtransition(
      userdata,
      { focusx: 5, focusy: BOARD_HEIGHT - 1 },
      'board-n',
      5,
      BOARD_HEIGHT - 1,
      0.016,
    )
    expect(userdata.panphase).toBe(true)
    expect(readgridbias(userdata)).toEqual({ dx: 0, dy: -1 })
    expect(readboardgrid(userdata)).toEqual({ x: 0, y: -1 })
  })

  it('non-edge from void resets boardgridx/y to origin', () => {
    const userdata: FocusUserData = {
      focusx: 100,
      focusy: 50,
      lfocusx: 10,
      lfocusy: 5,
      focussmooth: FOCUS_ANIM_RATE,
      currentboard: 'void',
      boardgridx: 4,
      boardgridy: 2,
    }
    stepfocuswithboardtransition(
      userdata,
      { focusx: 3, focusy: 7 },
      'title-board',
      3,
      7,
      0.016,
    )
    expect(userdata.panphase).toBe(false)
    expect(readboardgrid(userdata)).toEqual({ x: 0, y: 0 })
    expect(userdata.focusx).toBe(3)
    expect(userdata.focusy).toBe(7)
  })

  it('non-edge with boardfade resetorigin snaps grid to 0,0', () => {
    markboardfaderesetorigin()
    const userdata: FocusUserData = {
      focusx: 80,
      focusy: 40,
      lfocusx: 10,
      lfocusy: 5,
      focussmooth: FOCUS_ANIM_RATE,
      currentboard: 'explored',
      boardgridx: 3,
      boardgridy: 1,
    }
    stepfocuswithboardtransition(
      userdata,
      { focusx: 2, focusy: 4 },
      'title-board',
      2,
      4,
      0.016,
    )
    expect(readboardgrid(userdata)).toEqual({ x: 0, y: 0 })
    expect(userdata.focusx).toBe(2)
    expect(userdata.focusy).toBe(4)
  })

  it('non-edge #goto without reset keeps boardgridx/y slot', () => {
    const userdata: FocusUserData = {
      focusx: 65,
      focusy: 10,
      lfocusx: 5,
      lfocusy: 10,
      focussmooth: FOCUS_ANIM_RATE,
      currentboard: 'board-a',
      boardgridx: 1,
      boardgridy: 0,
    }
    stepfocuswithboardtransition(
      userdata,
      { focusx: 8, focusy: 12 },
      'board-goto',
      8,
      12,
      0.016,
    )
    expect(userdata.panphase).toBe(false)
    expect(readboardgrid(userdata)).toEqual({ x: 1, y: 0 })
    expect(userdata.focusx).toBe(BOARD_WIDTH + 8)
    expect(userdata.focusy).toBe(12)
  })
})
