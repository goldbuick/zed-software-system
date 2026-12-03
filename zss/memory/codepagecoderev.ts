/**
 * O(1) codepage code revision registry for kinddata freshness checks.
 * Avoids memoryreadcodepage on the warm memoryreadelementkind path.
 */
import { MAYBE, ispresent } from 'zss/mapping/types'

import type { CODE_PAGE } from './types'

const pagecoderev = new Map<string, number>()

export function memoryreadcodepagecoderev(pageid: string): number | undefined {
  return pagecoderev.get(pageid)
}

/** Register or bump revision after code (or stats-derived from code) changes. */
export function memorybumpcodepagecoderev(page: MAYBE<CODE_PAGE>): number {
  if (!ispresent(page?.id)) {
    return 0
  }
  const next = (page.coderev ?? 0) + 1
  page.coderev = next
  pagecoderev.set(page.id, next)
  return next
}

/** Ensure page is in the registry without bumping (import / first create). */
export function memoryensurecodepagecoderev(page: MAYBE<CODE_PAGE>): number {
  if (!ispresent(page?.id)) {
    return 0
  }
  page.coderev ??= 0
  pagecoderev.set(page.id, page.coderev)
  return page.coderev
}

export function memoryforgetcodepagecoderev(pageid: string): void {
  pagecoderev.delete(pageid)
}

export function memoryclearcodepagecoderev(): void {
  pagecoderev.clear()
}
