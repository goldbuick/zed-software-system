/**
 * Per-book wire cache for autosave serialize.
 * Runtime-only: exportgen is not in BOOK_KEYS / not written to URL saves.
 */
import type { FORMAT_OBJECT } from 'zss/feature/format'
import { MAYBE, ispresent } from 'zss/mapping/types'

import type { BOOK } from './types'

type CACHED_WIRE = {
  exportgen: number
  wire: FORMAT_OBJECT
}

const wirebybookid = new Map<string, CACHED_WIRE>()

/** Last packed URL string keyed by main + bookId:exportgen vector. */
let lastpackkey = ''
let lastpackresult = ''

export function memorybookexportgen(book: MAYBE<BOOK>): number {
  if (!ispresent(book)) {
    return 0
  }
  return book.exportgen ?? 0
}

export function memorymarkbookexportdirty(book: MAYBE<BOOK>): void {
  if (!ispresent(book)) {
    return
  }
  book.exportgen = (book.exportgen ?? 0) + 1
}

export function memoryreadcachedbookwire(
  book: MAYBE<BOOK>,
): MAYBE<FORMAT_OBJECT> {
  if (!ispresent(book?.id)) {
    return undefined
  }
  const cached = wirebybookid.get(book.id)
  if (cached?.exportgen !== memorybookexportgen(book)) {
    return undefined
  }
  return structuredClone(cached.wire)
}

export function memorywritecachedbookwire(
  book: MAYBE<BOOK>,
  wire: FORMAT_OBJECT,
): void {
  if (!ispresent(book?.id)) {
    return
  }
  wirebybookid.set(book.id, {
    exportgen: memorybookexportgen(book),
    wire: structuredClone(wire),
  })
}

export function memorybookexportcachepackkey(
  main: string | undefined,
  books: BOOK[],
): string {
  const parts: string[] = [main ?? '']
  for (let i = 0; i < books.length; ++i) {
    const book = books[i]
    parts.push(`${book.id}:${memorybookexportgen(book)}`)
  }
  return parts.join('|')
}

export function memoryreadcachedpackresult(key: string): string {
  if (key && key === lastpackkey) {
    return lastpackresult
  }
  return ''
}

export function memorywritecachedpackresult(key: string, result: string): void {
  lastpackkey = key
  lastpackresult = result
}

export function memoryclearbookexportcache(): void {
  wirebybookid.clear()
  lastpackkey = ''
  lastpackresult = ''
}
