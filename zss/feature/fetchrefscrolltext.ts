import { romread } from 'zss/rom'

export function fetchrefscrolltext(pagepath: string): string {
  return romread(`refscroll:${pagepath}`) ?? ''
}
