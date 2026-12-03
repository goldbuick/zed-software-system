import { ensurezstdwasm } from 'zss/feature/zstdwasm'
import {
  memorybookexportcachepackkey,
  memoryclearbookexportcache,
  memorymarkbookexportdirty,
  memoryreadcachedbookwire,
  memoryreadcachedpackresult,
  memorywritecachedbookwire,
  memorywritecachedpackresult,
} from 'zss/memory/bookexportcache'
import { memorycreatebook } from 'zss/memory/bookoperations'
import { memorycreatecodepage } from 'zss/memory/codepageoperations'
import { memoryserializesnapshot } from 'zss/memory/memorysnapshotio'
import { memoryresetbooks } from 'zss/memory/session'

describe('bookexportcache', () => {
  beforeAll(async () => {
    await ensurezstdwasm()
  })

  afterEach(() => {
    memoryresetbooks([])
    memoryclearbookexportcache()
  })

  it('reuses wire while exportgen matches', () => {
    const book = memorycreatebook([memorycreatecodepage('@wall\n', {})])
    const wire = ['id', book.id] as any
    memorywritecachedbookwire(book, wire)
    expect(memoryreadcachedbookwire(book)).toEqual(wire)
    memorymarkbookexportdirty(book)
    expect(memoryreadcachedbookwire(book)).toBeUndefined()
  })

  it('autosave cache returns same pack when gens unchanged', async () => {
    const book = memorycreatebook([
      memorycreatecodepage('@board idle\n', {
        board: {
          id: 'b1',
          name: 'idle',
          terrain: [],
          objects: {},
        },
      }),
    ])
    memoryresetbooks([book])
    const first = await memoryserializesnapshot(
      { main: book.id, books: [book] },
      false,
      { usecache: true },
    )
    expect(first.length).toBeGreaterThan(0)
    const key = memorybookexportcachepackkey(book.id, [book])
    expect(memoryreadcachedpackresult(key)).toBe(first)
    const second = await memoryserializesnapshot(
      { main: book.id, books: [book] },
      false,
      { usecache: true },
    )
    expect(second).toBe(first)
  })

  it('manual serialize clears pack cache', async () => {
    const book = memorycreatebook([memorycreatecodepage('@object a\n', {})])
    memoryresetbooks([book])
    const cached = await memoryserializesnapshot(
      { main: book.id, books: [book] },
      false,
      { usecache: true },
    )
    memorywritecachedpackresult('stale', cached)
    const full = await memoryserializesnapshot(
      { main: book.id, books: [book] },
      false,
      { usecache: false },
    )
    expect(full.length).toBeGreaterThan(0)
    expect(memoryreadcachedpackresult('stale')).toBe('')
  })
})
