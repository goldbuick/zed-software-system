import { pickotherrandompreset } from 'ops/mediapipe/ui/visualizerpresets/pickpreset'

describe('pickotherrandompreset', () => {
  it('returns the only preset when pool size is 1', () => {
    const only = {
      id: 'classicbars',
      start: () => ({ stop() {} }),
    }
    expect(pickotherrandompreset([only], 'classicbars').id).toBe('classicbars')
  })

  it('prefers a different id than current', () => {
    const pool = [
      { id: 'a', start: () => ({ stop() {} }) },
      { id: 'b', start: () => ({ stop() {} }) },
      { id: 'c', start: () => ({ stop() {} }) },
    ]
    for (let i = 0; i < 20; ++i) {
      expect(pickotherrandompreset(pool, 'a').id).not.toBe('a')
    }
  })
})
