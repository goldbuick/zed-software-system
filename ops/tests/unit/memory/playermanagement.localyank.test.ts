import { READ_LAYER, memoryreadelement } from 'zss/memory/boardaccess'
import { memorycreateboardobjectfromkind } from 'zss/memory/boardlifecycle'
import { memoryensureboardready } from 'zss/memory/boardlookup'
import { memorycreatebook, memorywriteflag } from 'zss/memory/bookoperations'
import {
  memorycreatecodepage,
  memoryreadcodepagedata,
} from 'zss/memory/codepageoperations'
import { memoryreadplayerboard } from 'zss/memory/playerboard'
import {
  memoryloginplayer,
  memorymoveplayertoboard,
} from 'zss/memory/playermanagement'
import { memoryresetbooks, memorywritemainbook } from 'zss/memory/session'
import { CODE_PAGE_TYPE, MEMORY_LABEL } from 'zss/memory/types'

describe('local multiplayer same-board lock', () => {
  afterEach(() => {
    memoryresetbooks([])
  })

  function setupboards() {
    const playerpage = memorycreatecodepage('@player\n', {})
    const title = memorycreatecodepage('@board title\n', {})
    const boarda = memorycreatecodepage('@board src\n', {})
    const boardb = memorycreatecodepage('@board dest\n', {})
    const book = memorycreatebook([playerpage, title, boarda, boardb])
    memoryresetbooks([book])
    memorywritemainbook(book.id)
    const src = memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(boarda)!
    const dest = memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(boardb)!
    const titleboard = memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(title)!
    src.id = boarda.id
    dest.id = boardb.id
    titleboard.id = title.id
    memoryensureboardready(src)
    memoryensureboardready(dest)
    memoryensureboardready(titleboard)
    return { book, src, dest, titleboard }
  }

  it('yanks local to same cell when primary teleports', () => {
    const { book, src, dest } = setupboards()
    const primary = 'pid_hostplayer01'
    const local = `${primary}local1`

    memorycreateboardobjectfromkind(
      src,
      { x: 5, y: 5 },
      MEMORY_LABEL.PLAYER,
      primary,
    )
    memorywriteflag(book, primary, 'board', src.id)
    if (!book.activelist.includes(primary)) {
      book.activelist.push(primary)
    }

    memorycreateboardobjectfromkind(
      src,
      { x: 6, y: 6 },
      MEMORY_LABEL.PLAYER,
      local,
    )
    memorywriteflag(book, local, 'board', src.id)
    if (!book.activelist.includes(local)) {
      book.activelist.push(local)
    }

    const ok = memorymoveplayertoboard(book, primary, dest.id, { x: 2, y: 3 })
    expect(ok).toBe(true)
    expect(dest.objects[primary]).toBeDefined()
    expect(dest.objects[local]).toBeDefined()
    expect(memoryreadelement(dest, { x: 2, y: 3 }, READ_LAYER.OBJECT)?.id).toBe(
      primary,
    )
    expect(dest.objects[local].x).toBe(2)
    expect(dest.objects[local].y).toBe(3)
    expect(memoryreadplayerboard(local)?.id).toBe(dest.id)
  })

  it('refuses local cross-board move away from primary', () => {
    const { book, src, dest } = setupboards()
    const primary = 'pid_hostplayer01'
    const local = `${primary}local1`

    memorycreateboardobjectfromkind(
      src,
      { x: 5, y: 5 },
      MEMORY_LABEL.PLAYER,
      primary,
    )
    memorywriteflag(book, primary, 'board', src.id)
    if (!book.activelist.includes(primary)) {
      book.activelist.push(primary)
    }

    memorycreateboardobjectfromkind(
      src,
      { x: 6, y: 6 },
      MEMORY_LABEL.PLAYER,
      local,
    )
    memorywriteflag(book, local, 'board', src.id)
    if (!book.activelist.includes(local)) {
      book.activelist.push(local)
    }

    const ok = memorymoveplayertoboard(book, local, dest.id, { x: 1, y: 1 })
    expect(ok).toBe(false)
    expect(src.objects[local]).toBeDefined()
    expect(dest.objects[local]).toBeUndefined()
  })

  it('spawns local login on primary board at primary PT', () => {
    const { book, src } = setupboards()
    const primary = 'pid_hostplayer01'
    const local = `${primary}local1`

    memorycreateboardobjectfromkind(
      src,
      { x: 8, y: 9 },
      MEMORY_LABEL.PLAYER,
      primary,
    )
    memorywriteflag(book, primary, 'board', src.id)
    memorywriteflag(book, primary, 'enterx', 8)
    memorywriteflag(book, primary, 'entery', 9)
    if (!book.activelist.includes(primary)) {
      book.activelist.push(primary)
    }

    expect(memoryloginplayer(local, {})).toBe(true)
    expect(memoryreadplayerboard(local)?.id).toBe(src.id)
    expect(src.objects[local]).toBeDefined()
    expect(src.objects[local].x).toBe(8)
    expect(src.objects[local].y).toBe(9)
  })
})
