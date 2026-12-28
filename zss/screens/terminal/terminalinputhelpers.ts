import type { IToken } from 'chevrotain'
import { stat, tokenize } from 'zss/feature/lang/lexer'

/** Next CLI history buffer. Keeps `#broadcast` and other commands. */
export function nextterminalhistory(
  buffer: string[],
  invoke: string,
): string[] {
  return ['', invoke, ...buffer.slice(1).filter((item) => item !== invoke)]
}

export function tokenizeline(line: string): IToken[] {
  try {
    const result = tokenize(line.length ? `${line}\n` : ' \n')
    const tokens = (result.tokens ?? []).filter((t) => (t.startLine ?? 1) === 1)
    let isfirst = true
    for (let i = 0; i < tokens.length; ++i) {
      const token = tokens[i]
      if (token.tokenTypeIdx === stat.tokenTypeIdx) {
        token.payload = isfirst
        isfirst = false
      }
    }
    return tokens
  } catch {
    return []
  }
}
