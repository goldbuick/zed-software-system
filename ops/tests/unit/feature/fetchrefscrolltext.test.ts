import { fetchrefscrolltext } from 'zss/feature/fetchrefscrolltext'
import { romread } from 'zss/rom'

jest.mock('zss/rom', () => ({
  romread: jest.fn(() => undefined),
}))

describe('fetchrefscrolltext', () => {
  beforeEach(() => {
    jest.mocked(romread).mockReset().mockReturnValue(undefined)
  })

  it('returns ROM text', () => {
    jest.mocked(romread).mockReturnValue('# rom doc')
    const result = fetchrefscrolltext('cliscroll')
    expect(romread).toHaveBeenCalledWith('refscroll:cliscroll')
    expect(result).toBe('# rom doc')
  })

  it('returns empty when ROM misses', () => {
    const result = fetchrefscrolltext('missing')
    expect(romread).toHaveBeenCalledWith('refscroll:missing')
    expect(result).toBe('')
  })
})
