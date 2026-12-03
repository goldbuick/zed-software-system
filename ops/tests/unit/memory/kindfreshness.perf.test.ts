import { memoryreadelementkind } from 'zss/memory/boards'
import {
  memorycreateboard,
  memorycreateboardobjectfromkind,
} from 'zss/memory/boardlifecycle'
import { memorycreatebook } from 'zss/memory/bookoperations'
import { memoryreadcodepagecoderev } from 'zss/memory/codepagecoderev'
import {
  memorycreatecodepage,
  memoryresetcodepagestats,
} from 'zss/memory/codepageoperations'
import { memoryresetbooks } from 'zss/memory/session'

/**
 * Documents the P2 kind-freshness win: warm reads hit coderev map, not
 * memoryreadcodepage. Chrome remasure target remains p50 memorytickmain
 * ~1.2-1.8ms after draw-dirty also benefits.
 */
describe('kind freshness remasure (unit)', () => {
  afterEach(() => {
    memoryresetbooks([])
  })

  it('warm path stays on stamped coderev without book scan', () => {
    const page = memorycreatecodepage('@wall\n@char 178\n', {})
    memoryresetbooks([memorycreatebook([page])])
    const board = memorycreateboard()
    const object = memorycreateboardobjectfromkind(
      board,
      { x: 0, y: 0 },
      'wall',
    )
    expect(object).toBeDefined()

    const first = memoryreadelementkind(object)
    expect(first?.char).toBe(178)
    const rev = object!.kindsourcecoderev
    expect(rev).toBe(memoryreadcodepagecoderev(page.id))

    const t0 = performance.now()
    for (let i = 0; i < 5000; ++i) {
      memoryreadelementkind(object)
    }
    const elapsed = performance.now() - t0
    expect(object!.kindsourcecoderev).toBe(rev)
    // Soft ceiling: 5000 warm reads should be well under 100ms on CI.
    expect(elapsed).toBeLessThan(100)

    page.code = '@wall\n@char 200\n'
    memoryresetcodepagestats(page)
    expect(memoryreadelementkind(object)?.char).toBe(200)
  })
})
