import type { CHIP } from 'zss/chip'
import { readargs } from 'zss/words/reader'
import { ARG_TYPE, WORD } from 'zss/words/types'

/** Case-insensitive regex; capture group 1 -> first name. Misses store 0. */
export function regexcaptures(
  chip: CHIP,
  haystack: string,
  pattern: string,
  words: WORD[],
  start: number,
) {
  const regex = new RegExp(pattern, 'i')
  const result = regex.exec(haystack) ?? []
  let m = 1
  for (let i = start; i < words.length; ) {
    const [name, next] = readargs(words, i, [ARG_TYPE.NAME])
    chip.set(name, result[m] ?? 0)
    ++m
    i = next
  }
}
