import { isunresolvedlocalshortid } from 'zss/feature/storage'

describe('isunresolvedlocalshortid', () => {
  it('matches human-id style local short hashes', () => {
    expect(isunresolvedlocalshortid('slowallmasksbthesleepily')).toBe(true)
    expect(isunresolvedlocalshortid('quickredfox')).toBe(true)
  })

  it('rejects real base64url-looking payloads', () => {
    expect(isunresolvedlocalshortid('AbCdEf123_-xyz')).toBe(false)
    expect(isunresolvedlocalshortid('abc-def_ghi')).toBe(false)
    expect(isunresolvedlocalshortid('ABC')).toBe(false)
  })

  it('rejects empty and out-of-range lengths', () => {
    expect(isunresolvedlocalshortid('')).toBe(false)
    expect(isunresolvedlocalshortid('short')).toBe(false)
    expect(isunresolvedlocalshortid('a'.repeat(97))).toBe(false)
  })
})
