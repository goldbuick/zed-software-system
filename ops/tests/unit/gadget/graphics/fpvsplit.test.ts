import {
  BOARD_SPLIT_GUTTER_PX,
  boardsplitbuildpanes,
  boardsplitpanerects,
  boardsplitshouldsplit,
  boardsplitsortcandidates,
  boardsplitvisibleplayers,
} from 'zss/gadget/graphics/boardsplit'

describe('boardsplitsortcandidates', () => {
  it('puts login first and sorts locals by localN (local1 before local10)', () => {
    expect(
      boardsplitsortcandidates('host', [
        'hostlocal10',
        'hostlocal2',
        'hostlocal1',
      ]),
    ).toEqual(['host', 'hostlocal1', 'hostlocal2', 'hostlocal10'])
  })

  it('dedupes and skips empty / login duplicates', () => {
    expect(
      boardsplitsortcandidates('host', [
        'host',
        'hostlocal1',
        '',
        'hostlocal1',
      ]),
    ).toEqual(['host', 'hostlocal1'])
  })
})

describe('boardsplitvisibleplayers', () => {
  it('returns all candidates when four or fewer', () => {
    expect(boardsplitvisibleplayers(['a', 'b', 'c'], 'a')).toEqual([
      'a',
      'b',
      'c',
    ])
  })

  it('windows four panes starting at displayplayer and wraps', () => {
    const five = ['p0', 'p1', 'p2', 'p3', 'p4']
    expect(boardsplitvisibleplayers(five, 'p2')).toEqual([
      'p2',
      'p3',
      'p4',
      'p0',
    ])
    expect(boardsplitvisibleplayers(five, 'p2')).not.toContain('p1')
  })

  it('starts at index 0 when displayplayer is missing', () => {
    expect(boardsplitvisibleplayers(['a', 'b', 'c', 'd', 'e'], 'z')).toEqual([
      'a',
      'b',
      'c',
      'd',
    ])
  })
})

describe('boardsplitpanerects', () => {
  const W = 200
  const H = 100
  const G = BOARD_SPLIT_GUTTER_PX

  function area(rects: ReturnType<typeof boardsplitpanerects>) {
    return rects.reduce((sum, r) => sum + r.width * r.height, 0)
  }

  function overlaps(
    a: { x: number; y: number; width: number; height: number },
    b: { x: number; y: number; width: number; height: number },
  ) {
    return !(
      a.x + a.width <= b.x ||
      b.x + b.width <= a.x ||
      a.y + a.height <= b.y ||
      b.y + b.height <= a.y
    )
  }

  it('covers the full frame for one pane', () => {
    expect(boardsplitpanerects(1, W, H)).toEqual([
      { x: 0, y: 0, width: W, height: H },
    ])
  })

  it('splits left/right for two with gutter and no overlap', () => {
    const rects = boardsplitpanerects(2, W, H, G)
    expect(rects).toHaveLength(2)
    expect(rects[0].x).toBe(0)
    expect(rects[1].x).toBe(rects[0].width + G)
    expect(rects[0].width + G + rects[1].width).toBe(W)
    expect(overlaps(rects[0], rects[1])).toBe(false)
    expect(area(rects)).toBeCloseTo(W * H - G * H)
  })

  it('uses three quadrants for three (BR empty)', () => {
    const rects = boardsplitpanerects(3, W, H, G)
    expect(rects).toHaveLength(3)
    for (let i = 0; i < rects.length; ++i) {
      for (let j = i + 1; j < rects.length; ++j) {
        expect(overlaps(rects[i], rects[j])).toBe(false)
      }
    }
    const halfw = (W - G) * 0.5
    const halfh = (H - G) * 0.5
    expect(rects[0]).toEqual({
      x: 0,
      y: halfh + G,
      width: halfw,
      height: halfh,
    })
    expect(rects[2]).toEqual({ x: 0, y: 0, width: halfw, height: halfh })
  })

  it('fills four quadrants with gutters and no overlap', () => {
    const rects = boardsplitpanerects(4, W, H, G)
    expect(rects).toHaveLength(4)
    for (let i = 0; i < rects.length; ++i) {
      for (let j = i + 1; j < rects.length; ++j) {
        expect(overlaps(rects[i], rects[j])).toBe(false)
      }
    }
    const covered = area(rects)
    const gutters = G * H + G * (W - G)
    expect(covered).toBeCloseTo(W * H - gutters)
  })
})

describe('boardsplitshouldsplit', () => {
  it('does not split same non-FPV mode', () => {
    expect(boardsplitshouldsplit(['flat', 'flat'])).toBe(false)
    expect(boardsplitshouldsplit(['mode7', 'mode7'])).toBe(false)
  })

  it('splits mixed modes and any FPV', () => {
    expect(boardsplitshouldsplit(['flat', 'mode7'])).toBe(true)
    expect(boardsplitshouldsplit(['fpv', 'fpv'])).toBe(true)
    expect(boardsplitshouldsplit(['fpv', 'flat'])).toBe(true)
  })

  it('does not split a single pane', () => {
    expect(boardsplitshouldsplit(['fpv'])).toBe(false)
  })
})

describe('boardsplitbuildpanes', () => {
  it('drops players without a board and collapses to full frame', () => {
    const panes = boardsplitbuildpanes({
      login: 'host',
      connectedlocalids: ['hostlocal1'],
      displayplayer: 'host',
      playerswithboard: ['host'],
      graphicsbyplayer: { host: 'fpv', hostlocal1: 'fpv' },
      framewidth: 100,
      frameheight: 50,
    })
    expect(panes).toEqual([
      {
        player: 'host',
        rect: { x: 0, y: 0, width: 100, height: 50 },
      },
    ])
  })

  it('keeps a single display view when visible players share a non-FPV mode', () => {
    const panes = boardsplitbuildpanes({
      login: 'host',
      connectedlocalids: ['hostlocal1'],
      displayplayer: 'host',
      playerswithboard: new Set(['host', 'hostlocal1']),
      graphicsbyplayer: { host: 'flat', hostlocal1: 'flat' },
      framewidth: 100,
      frameheight: 50,
    })
    expect(panes).toEqual([
      {
        player: 'host',
        rect: { x: 0, y: 0, width: 100, height: 50 },
      },
    ])
  })

  it('splits mixed flat/mode7 panes side by side', () => {
    const panes = boardsplitbuildpanes({
      login: 'host',
      connectedlocalids: ['hostlocal1'],
      displayplayer: 'host',
      playerswithboard: new Set(['host', 'hostlocal1']),
      graphicsbyplayer: { host: 'flat', hostlocal1: 'mode7' },
      framewidth: 100,
      frameheight: 50,
      gutter: 2,
    })
    expect(panes.map((p) => p.player)).toEqual(['host', 'hostlocal1'])
    expect(panes[0].rect.width).toBe(49)
    expect(panes[1].rect.x).toBe(51)
  })

  it('layouts two ready FPV players side by side', () => {
    const panes = boardsplitbuildpanes({
      login: 'host',
      connectedlocalids: ['hostlocal1'],
      displayplayer: 'host',
      playerswithboard: new Set(['host', 'hostlocal1']),
      graphicsbyplayer: { host: 'fpv', hostlocal1: 'fpv' },
      framewidth: 100,
      frameheight: 50,
      gutter: 2,
    })
    expect(panes.map((p) => p.player)).toEqual(['host', 'hostlocal1'])
    expect(panes[0].rect.width).toBe(49)
    expect(panes[1].rect.x).toBe(51)
  })
})
