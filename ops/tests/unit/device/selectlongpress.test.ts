import {
  SELECT_LONGPRESS_MS,
  selectpressdown,
  selectpressisshort,
  selectpressmarklong,
  selectpressshouldlong,
} from 'zss/device/selectlongpress'

describe('selectlongpress', () => {
  it('treats early release as short press', () => {
    const state = selectpressdown(1000)
    expect(selectpressshouldlong(state, 1000 + SELECT_LONGPRESS_MS - 1)).toBe(
      false,
    )
    expect(selectpressisshort(state)).toBe(true)
  })

  it('fires long once past threshold and blocks short on release', () => {
    let state = selectpressdown(1000)
    expect(selectpressshouldlong(state, 1000 + SELECT_LONGPRESS_MS)).toBe(true)
    state = selectpressmarklong(state)
    expect(selectpressshouldlong(state, 1000 + SELECT_LONGPRESS_MS * 2)).toBe(
      false,
    )
    expect(selectpressisshort(state)).toBe(false)
  })

  it('treats missing state as not short', () => {
    expect(selectpressisshort(undefined)).toBe(false)
  })
})
