import {
  CYCLE_DEFAULT,
  advancecurrenttick,
  tickactive,
} from 'zss/mapping/tick'

describe(' currenttick cycle gate', () => {
  it('never runs cycle 0', () => {
    expect(tickactive(0, 0, 0)).toBe(false)
    expect(tickactive(5, 0, 2)).toBe(false)
    expect(tickactive(1, -1, 0)).toBe(false)
  })

  it('phases same cycle by stat index', () => {
    expect(tickactive(6, 3, 0)).toBe(true)
    expect(tickactive(6, 3, 1)).toBe(false)
    expect(tickactive(7, 3, 1)).toBe(true)
    expect(tickactive(8, 3, 2)).toBe(true)
    expect(tickactive(8, 3, 0)).toBe(false)
  })

  it('wraps 420 back to 1', () => {
    expect(advancecurrenttick(419)).toBe(420)
    expect(advancecurrenttick(420)).toBe(1)
    expect(advancecurrenttick(1)).toBe(2)
  })

  it('uses the default cycle of 3 in the same formula', () => {
    expect(tickactive(0, CYCLE_DEFAULT, 0)).toBe(true)
    expect(tickactive(1, CYCLE_DEFAULT, 0)).toBe(false)
    expect(tickactive(1, CYCLE_DEFAULT, 1)).toBe(true)
  })
})
