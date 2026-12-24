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

import { compileast } from 'zss/feature/lang/ast'
import { transformast } from 'zss/feature/lang/transformer'

function emit(source: string) {
  const r = compileast(source)
  expect(r.errors ?? []).toEqual([])
  expect(r.ast).toBeDefined()
  return transformast(r.ast!).code as string
}

describe('brace flag template codegen', () => {
  it('emits print(get(color)) join with literal key, no opplus', () => {
    const code = emit('#set "${color}key"\n')
    expect(code).toContain("api.print(api.get('color'), 'color')")
    expect(code).toContain("'key'")
    expect(code).not.toContain('opplus')
    expect(code).toContain("api.command('set'")
  })

  it('emits a quoted hotkey badge as one hyperlink argument', () => {
    const code = emit('!menu hk 1 " 1 " next;Go\n')
    expect(code).toContain("api.hyperlink(")
    expect(code).toContain("' 1 '")
    expect(code).not.toContain(`'"'`)
  })

  it('still emits key$color as prefix join', () => {
    const code = emit('#set "key$color"\n')
    expect(code).toContain("api.print(api.get('color'), 'color')")
    expect(code).not.toContain('opplus')
    expect(code).toContain("'key'")
  })

  it('keeps $fadein / $fadeout literal in chat text', () => {
    const fadein = emit('$fadein hello\n')
    expect(fadein).toContain("'$fadein hello'")
    expect(fadein).not.toContain("api.get('fadein')")

    const fadeout = emit('$fadeout\n')
    expect(fadeout).toContain("'$fadeout'")
    expect(fadeout).not.toContain("api.get('fadeout')")
  })

  it('keeps new screen fx directives literal in chat text', () => {
    for (const directive of [
      '$shake',
      '$flash',
      '$rumble',
      '$wipein',
      '$wipeout',
      '$irisin',
      '$irisout',
    ]) {
      const code = emit(`${directive} hello\n`)
      expect(code).toContain(`'${directive} hello'`)
      expect(code).not.toContain(`api.get('${directive.slice(1)}')`)
    }
  })
})
