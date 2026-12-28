import { renderbytes } from 'zss/feature/parse/ansilove'
import type { DisplayData } from 'zss/feature/parse/ansilove/types'

function parse(filetype: string, parts: number[][]) {
  let result: DisplayData | undefined
  renderbytes(
    Uint8Array.from(parts.flat()),
    (data) => {
      result = data
    },
    { filetype },
  )
  if (!result) {
    throw new Error('no screen data')
  }
  return result
}

function filled(count: number, value: number) {
  return new Array<number>(count).fill(value)
}

describe('ansilove embedded font skip', () => {
  it('reads ADF cells after the font', () => {
    const cells = filled(160, 0)
    cells[0] = 65
    cells[1] = 0x21
    const data = parse('adf', [[1], filled(192, 63), filled(4096, 0xaa), cells])
    expect(data.screen[0]).toEqual([65, 1, 2])
    expect(data.palette?.[0][0]).toBe(255)
  })

  it('reads the IDF palette after the font', () => {
    const header = filled(12, 0)
    const data = parse('idf', [
      header,
      [66, 0x21],
      filled(4096, 0xaa),
      filled(48, 63),
    ])
    expect(data.screen[0]).toEqual([66, 1, 2])
    expect(data.palette?.[0][0]).toBe(255)
  })

  it('reads XBin cells after a custom-height font', () => {
    const header = [88, 66, 73, 78, 26, 1, 0, 1, 0, 8, 3]
    const data = parse('xb', [
      header,
      filled(48, 63),
      filled(2048, 0xaa),
      [67, 0x21],
    ])
    expect(data.screen[0]).toEqual([67, 1, 2])
    expect(data.palette?.[0][0]).toBe(255)
  })
})
