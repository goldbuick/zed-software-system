import { loadcharsetfrombytes } from 'zss/feature/bytes'
import { FILE_BYTES_PER_CHAR } from 'zss/gadget/data/types'
import { memoryupdateboardvisuals } from 'zss/memory/boardvisuals'
import { memorycreatebook } from 'zss/memory/bookoperations'
import {
  memorycreatecodepage,
  memoryreadcodepagedata,
  memoryresetcodepagestats,
} from 'zss/memory/codepageoperations'
import {
  memoryreadexitboard,
  memoryreadoverboard,
  memoryreadunderboard,
} from 'zss/memory/boards'
import { memoryresetbooks } from 'zss/memory/session'
import { CODE_PAGE, CODE_PAGE_TYPE } from 'zss/memory/types'

function boardpage(code: string) {
  return memorycreatecodepage(code, {})
}

function unpack(page: CODE_PAGE) {
  memoryresetcodepagestats(page)
  return memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(page)!
}

function charsetpage(name: string) {
  const page = memorycreatecodepage(`@charset ${name}\n`, {})
  const data = memoryreadcodepagedata<CODE_PAGE_TYPE.CHARSET>(page)!
  const glyphs = new Uint8Array(256 * FILE_BYTES_PER_CHAR)
  glyphs.fill(1)
  const bitmap = loadcharsetfrombytes(glyphs)!
  Object.assign(data, bitmap)
  return page
}

describe('board link cache reset', () => {
  afterEach(() => {
    memoryresetbooks([])
  })

  it('clears overboard when @over changes and the next read uses the new board', () => {
    const town = boardpage('@board town\n')
    const field = boardpage('@board field\n')
    const here = boardpage('@board here\n@over town\n')
    memoryresetbooks([memorycreatebook([town, field, here])])
    const board = unpack(here)
    expect(memoryreadoverboard(board)?.id).toBe(town.id)
    expect(board.overboard).toBe(town.id)

    here.code = '@board here\n@over field\n'
    unpack(here)
    expect(board.overboard).toBeUndefined()
    expect(memoryreadoverboard(board)?.id).toBe(field.id)
  })

  it('clears underboard when @under changes', () => {
    const cave = boardpage('@board cave\n')
    const pit = boardpage('@board pit\n')
    const here = boardpage('@board here\n@under cave\n')
    memoryresetbooks([memorycreatebook([cave, pit, here])])
    const board = unpack(here)
    expect(memoryreadunderboard(board)?.id).toBe(cave.id)

    here.code = '@board here\n@under pit\n'
    unpack(here)
    expect(board.underboard).toBeUndefined()
    expect(memoryreadunderboard(board)?.id).toBe(pit.id)
  })

  it('drops a title self-match once @over changes to overland1', () => {
    const title = boardpage('@board title\n@over over\n')
    const land = boardpage('@board overland1\n')
    memoryresetbooks([memorycreatebook([title, land])])
    const board = unpack(title)
    expect(memoryreadoverboard(board)?.id).toBe(title.id)
    expect(board.overboard).toBe(title.id)

    title.code = '@board title\n@over overland1\n'
    unpack(title)
    expect(board.overboard).toBeUndefined()
    expect(memoryreadoverboard(board)?.id).toBe(land.id)
  })

  it('clears charsetpage and palettepage when those stats change', () => {
    const dawn = charsetpage('dawn')
    const dusk = charsetpage('dusk')
    const warm = memorycreatecodepage('@palette warm\n', {})
    const cool = memorycreatecodepage('@palette cool\n', {})
    const here = boardpage('@board here\n@charset dawn\n@palette warm\n')
    memoryresetbooks([memorycreatebook([dawn, dusk, warm, cool, here])])
    const board = unpack(here)
    memoryupdateboardvisuals(board)
    expect(board.charsetpage).toBe(dawn.id)
    expect(board.palettepage).toBe(warm.id)

    here.code = '@board here\n@charset dusk\n@palette cool\n'
    unpack(here)
    expect(board.charsetpage).toBeUndefined()
    expect(board.palettepage).toBeUndefined()
    memoryupdateboardvisuals(board)
    expect(board.charsetpage).toBe(dusk.id)
    expect(board.palettepage).toBe(cool.id)
  })

  it('clears exiteastboard when @exiteast changes', () => {
    const east = boardpage('@board east\n')
    const far = boardpage('@board far\n')
    const here = boardpage('@board here\n@exiteast east\n')
    memoryresetbooks([memorycreatebook([east, far, here])])
    const board = unpack(here)
    expect(memoryreadexitboard(board, 'exiteast')?.id).toBe(east.id)
    expect(board.exiteastboard).toBe(east.id)

    here.code = '@board here\n@exiteast far\n'
    unpack(here)
    expect(board.exiteastboard).toBeUndefined()
    expect(memoryreadexitboard(board, 'exiteast')?.id).toBe(far.id)
  })

  it('returns the cached exit id while the string is unchanged', () => {
    const east = boardpage('@board east\n')
    const here = boardpage('@board here\n@exiteast east\n')
    memoryresetbooks([memorycreatebook([east, here])])
    const board = unpack(here)
    expect(memoryreadexitboard(board, 'exiteast')?.id).toBe(east.id)
    board.exiteast = 'missing'
    expect(memoryreadexitboard(board, 'exiteast')?.id).toBe(east.id)
  })
})
