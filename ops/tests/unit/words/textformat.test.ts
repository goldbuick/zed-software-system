import {
  BraceFlag,
  Fadein,
  Fadeout,
  Irisin,
  MaybeFlag,
  StringLiteral,
  flagnamefromtoken,
  hasbonk,
  hascenter,
  hasfadein,
  hasfadeout,
  hasflash,
  hasirisin,
  hasrumble,
  hasshake,
  haswipein,
  hasticker,
  hastoast,
  haszap,
  stripbonk,
  stripfadein,
  stripfadeout,
  striprumble,
  stripshake,
  stripzap,
  tokenize,
} from 'zss/words/textformat'

describe('textformat brace / maybe flags', () => {
  it('tokenizes ${color}key as BraceFlag then literal key', () => {
    const result = tokenize('${color}key')
    expect(result.errors).toEqual([])
    expect(result.tokens.map((t) => t.tokenType)).toEqual([
      BraceFlag,
      StringLiteral,
    ])
    expect(flagnamefromtoken(result.tokens[0])).toBe('color')
    expect(result.tokens[1].image).toBe('key')
  })

  it('keeps $colorkey as a single MaybeFlag name', () => {
    const result = tokenize('$colorkey')
    expect(result.errors).toEqual([])
    expect(result.tokens).toHaveLength(1)
    expect(result.tokens[0].tokenType).toBe(MaybeFlag)
    expect(flagnamefromtoken(result.tokens[0])).toBe('colorkey')
  })

  it('tokenizes key$color as literal then MaybeFlag', () => {
    const result = tokenize('key$color')
    expect(result.errors).toEqual([])
    expect(result.tokens.map((t) => t.tokenType)).toEqual([
      StringLiteral,
      MaybeFlag,
    ])
    expect(result.tokens[0].image).toBe('key')
    expect(flagnamefromtoken(result.tokens[1])).toBe('color')
  })
})

describe('textformat line attributes', () => {
  describe('hascenter', () => {
    it('strips $CENTER and returns the remainder (no trim)', () => {
      expect(hascenter('$CENTER hello')).toBe(' hello')
    })

    it('matches case-insensitively', () => {
      expect(hascenter('$center hi')).toBe(' hi')
    })

    it('returns undefined when marker is absent', () => {
      expect(hascenter('plain text')).toBeUndefined()
    })
  })

  describe('hasticker', () => {
    it('strips $TICKER and trims the result', () => {
      expect(hasticker('$TICKER hello world')).toBe('hello world')
    })

    it('matches embedded markers anywhere in the line', () => {
      expect(hasticker('prefix $TICKER suffix')).toBe('prefix  suffix'.trim())
    })

    it('matches case-insensitively', () => {
      expect(hasticker('$ticker hi')).toBe('hi')
    })

    it('returns undefined when marker is absent', () => {
      expect(hasticker('plain text')).toBeUndefined()
    })
  })

  describe('hastoast', () => {
    it('strips $TOAST and trims the result', () => {
      expect(hastoast('$TOAST hello world')).toBe('hello world')
    })

    it('matches case-insensitively', () => {
      expect(hastoast('$toast hi')).toBe('hi')
    })

    it('returns undefined when marker is absent', () => {
      expect(hastoast('plain text')).toBeUndefined()
    })
  })

  describe('hasbonk', () => {
    it('detects $BONK', () => {
      expect(hasbonk('$BONK hello')).toBe(true)
    })

    it('matches case-insensitively', () => {
      expect(hasbonk('hi $bonk there')).toBe(true)
    })

    it('returns false when marker is absent', () => {
      expect(hasbonk('plain text')).toBe(false)
    })
  })

  describe('stripbonk', () => {
    it('removes $BONK and trims the remainder', () => {
      expect(stripbonk('$BONK hello world')).toBe('hello world')
    })

    it('matches case-insensitively', () => {
      expect(stripbonk('$bonk hi')).toBe('hi')
    })

    it('returns the original text (trimmed) when marker is absent', () => {
      expect(stripbonk('plain text')).toBe('plain text')
    })

    it('handles a bonk-only line by returning an empty string', () => {
      expect(stripbonk('$BONK')).toBe('')
    })
  })

  describe('haszap', () => {
    it('detects $ZAP', () => {
      expect(haszap('$ZAP hello')).toBe(true)
    })

    it('matches case-insensitively', () => {
      expect(haszap('hi $zap there')).toBe(true)
    })

    it('returns false when marker is absent', () => {
      expect(haszap('plain text')).toBe(false)
    })
  })

  describe('stripzap', () => {
    it('removes $ZAP and trims the remainder', () => {
      expect(stripzap('$ZAP hello world')).toBe('hello world')
    })

    it('matches case-insensitively', () => {
      expect(stripzap('$zap hi')).toBe('hi')
    })

    it('returns the original text (trimmed) when marker is absent', () => {
      expect(stripzap('plain text')).toBe('plain text')
    })

    it('handles a zap-only line by returning an empty string', () => {
      expect(stripzap('$ZAP')).toBe('')
    })
  })

  describe('hasfadeout', () => {
    it('detects $FADEOUT', () => {
      expect(hasfadeout('$FADEOUT hello')).toBe(true)
    })

    it('matches case-insensitively', () => {
      expect(hasfadeout('hi $fadeout there')).toBe(true)
    })

    it('returns false when marker is absent', () => {
      expect(hasfadeout('plain text')).toBe(false)
    })
  })

  describe('stripfadeout', () => {
    it('removes $FADEOUT and trims the remainder', () => {
      expect(stripfadeout('$FADEOUT hello world')).toBe('hello world')
    })

    it('handles a fadeout-only line by returning an empty string', () => {
      expect(stripfadeout('$FADEOUT')).toBe('')
    })
  })

  describe('hasfadein', () => {
    it('detects $FADEIN', () => {
      expect(hasfadein('$FADEIN hello')).toBe(true)
    })

    it('matches case-insensitively', () => {
      expect(hasfadein('hi $fadein there')).toBe(true)
    })

    it('returns false when marker is absent', () => {
      expect(hasfadein('plain text')).toBe(false)
    })
  })

  describe('stripfadein', () => {
    it('removes $FADEIN and trims the remainder', () => {
      expect(stripfadein('$FADEIN hello world')).toBe('hello world')
    })

    it('handles a fadein-only line by returning an empty string', () => {
      expect(stripfadein('$FADEIN')).toBe('')
    })
  })

  it('tokenizes $fadein / $fadeout as directives, not flags', () => {
    const fadein = tokenize('$fadein hello')
    expect(fadein.errors).toEqual([])
    expect(fadein.tokens[0].tokenType).toBe(Fadein)
    expect(flagnamefromtoken(fadein.tokens[0])).toBeUndefined()

    const fadeout = tokenize('$FADEOUT')
    expect(fadeout.errors).toEqual([])
    expect(fadeout.tokens[0].tokenType).toBe(Fadeout)
    expect(flagnamefromtoken(fadeout.tokens[0])).toBeUndefined()
  })

  it('tokenizes new screen fx directives, not flags', () => {
    expect(tokenize('$irisin').tokens[0].tokenType).toBe(Irisin)
    expect(haswipein('$WIPEIN go')).toBe(true)
    expect(hasirisin('$irisin')).toBe(true)
    expect(hasshake('$shake')).toBe(true)
    expect(hasflash('$FLASH')).toBe(true)
    expect(hasrumble('$rumble')).toBe(true)
    expect(stripshake('$shake hi')).toBe('hi')
    expect(striprumble('$RUMBLE')).toBe('')
  })
})
