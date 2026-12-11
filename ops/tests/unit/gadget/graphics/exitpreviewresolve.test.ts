import { createtiles } from 'zss/gadget/data/types'
import type { CACHED_BOARD_LAYERS } from 'zss/gadget/data/zustandstores'
import { resolveexitpreview } from 'zss/gadget/graphics/exitpreviewresolve'
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  CORNER_EXIT_DISPUTED,
} from 'zss/memory/types'

function emptycache() {
  return new Map<string, CACHED_BOARD_LAYERS>()
}

function snapshot(
  id: string,
  over: ReturnType<typeof createtiles>[] = [],
): CACHED_BOARD_LAYERS {
  const mid = createtiles('p', 0, BOARD_WIDTH, BOARD_HEIGHT)
  mid.id = id
  return { layers: [mid], over }
}

describe('resolveexitpreview', () => {
  it('uses undiscovered placeholder when exit id is empty', () => {
    const r = resolveexitpreview('', emptycache(), 'ne')
    expect(r.layers.length).toBe(1)
    expect(r.layers[0].id).toBe('exitundiscovered:ne')
    expect(r.overstart).toBe(1)
  })

  it('treats CORNER_EXIT_DISPUTED as undiscovered placeholder', () => {
    const m = emptycache()
    m.set('realboard', snapshot('real'))
    const r = resolveexitpreview(CORNER_EXIT_DISPUTED, m, 'ne')
    expect(r.layers.length).toBe(1)
    expect(r.layers[0].id).toBe('exitundiscovered:ne')
  })

  it('uses cache when present', () => {
    const cached = snapshot('cached-tiles')
    const m = new Map([['bid', cached]])
    const r = resolveexitpreview('bid', m, 'e')
    expect(r.layers).toEqual(cached.layers)
    expect(r.overstart).toBe(1)
  })

  it('appends the over board when asked', () => {
    const over = createtiles('p', 1, BOARD_WIDTH, BOARD_HEIGHT)
    over.id = 'over-tiles'
    const cached = snapshot('cached-tiles', [over])
    const m = new Map([['bid', cached]])
    const r = resolveexitpreview('bid', m, 'e', false, true)
    expect(r.layers.map((layer) => layer.id)).toEqual([
      'cached-tiles',
      'over-tiles',
    ])
    expect(r.overstart).toBe(1)
  })

  it('leaves the over board off when withover is false', () => {
    const over = createtiles('p', 1, BOARD_WIDTH, BOARD_HEIGHT)
    over.id = 'over-tiles'
    const cached = snapshot('cached-tiles', [over])
    const m = new Map([['bid', cached]])
    const r = resolveexitpreview('bid', m, 'ne', false, false)
    expect(r.layers.map((layer) => layer.id)).toEqual(['cached-tiles'])
    expect(r.overstart).toBe(1)
  })

  it('falls back to placeholder when id set but cache empty', () => {
    const r = resolveexitpreview('unvisited', emptycache(), 'w')
    expect(r.layers[0].id).toBe('exitundiscovered:w')
  })

  it('omits placeholder when hasunderboard and exit id is empty', () => {
    const r = resolveexitpreview('', emptycache(), 'ne', true)
    expect(r.layers.length).toBe(0)
    expect(r.overstart).toBe(0)
  })

  it('omits placeholder when hasunderboard and CORNER_EXIT_DISPUTED', () => {
    const m = emptycache()
    m.set('realboard', snapshot('real'))
    const r = resolveexitpreview(CORNER_EXIT_DISPUTED, m, 'ne', true)
    expect(r.layers.length).toBe(0)
  })

  it('omits placeholder when hasunderboard and cache empty for id', () => {
    const r = resolveexitpreview('unvisited', emptycache(), 'w', true)
    expect(r.layers.length).toBe(0)
  })

  it('uses cache when hasunderboard and cache present', () => {
    const cached = snapshot('cached-tiles')
    const m = new Map([['bid', cached]])
    const r = resolveexitpreview('bid', m, 'e', true)
    expect(r.layers).toEqual(cached.layers)
  })
})
