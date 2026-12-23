jest.mock('zss/config', () => ({
  RUNTIME: {
    YIELD_AT_COUNT: 512,
    DRAW_CHAR_SCALE: 2,
    DRAW_CHAR_WIDTH: () => 16,
    DRAW_CHAR_HEIGHT: () => 28,
  },
  LANG_DEV: false,
  LANG_TYPES: false,
  DEBUG_SHOW_CODE: false,
  TRACE_CODE: '',
  DEBUG_LOG: false,
}))

jest.mock('zss/words/textformat', () => ({
  MaybeFlag: { name: 'MaybeFlag' },
  BraceFlag: { name: 'BraceFlag' },
  flagnamefromtoken: () => undefined,
  tokenize: () => ({ errors: [{ message: 'mock' }], tokens: [] }),
}))

import { compileast } from 'zss/feature/lang/ast'
import { transformast } from 'zss/feature/lang/transformer'

function assertcompile(source: string) {
  const r = compileast(source)
  expect(r.errors ?? []).toEqual([])
  expect(r.ast).toBeDefined()
  return r.ast!
}

function emit(source: string) {
  const ast = assertcompile(source)
  const out = transformast(ast)
  expect(out.code).toBeDefined()
  return out.code as string
}

describe('pair dir arith expr args', () => {
  it('keeps simple pair-dir forms', () => {
    assertcompile('#go by p2 p3\n')
    assertcompile('#duplicate by 1 0 by 0 0\n')
    assertcompile('#go at 4 5\n')
    assertcompile('#go away p2 p3\n')
    assertcompile('#go toward 1 2\n')
  })

  it('parses by with additive math', () => {
    const code = emit('#go by p2 + 1 p3 - 1\n')
    expect(code).toMatch(/opplus|opminus/)
    assertcompile('#go by p2 * 2 p3\n')
  })

  it('parses parenthesized pair args', () => {
    const code = emit('#go by (playerx - thisx) 0\n')
    expect(code).toContain('opminus')
  })

  it('parses short go and try pair exprs', () => {
    assertcompile('/ by p2 * 2 p3\n')
    assertcompile('? by p2 + 1 p3\n')
  })

  it('parses any-by with math before the kind', () => {
    assertcompile('#if any by p2 + 1 p3 player do\n #end\n#done\n')
  })
})
