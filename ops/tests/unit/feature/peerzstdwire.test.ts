import { decodepeerwire, encodepeerwire } from 'zss/feature/peerzstdwire'
import { ensurezstdwasm } from 'zss/feature/zstdwasm'

describe('peerzstdwire', () => {
  beforeAll(async () => {
    await ensurezstdwasm()
  })

  it('round-trips a minimal MESSAGE without zstd framing body', () => {
    const message = {
      session: 's1',
      player: 'p1',
      id: 'i1',
      sender: 'snd',
      target: 'ticktock',
      data: { n: 42 },
    }
    const wire = encodepeerwire(message)
    expect(wire[0]).toBe(0x5a)
    expect(wire[1]).toBe(0x00) // raw
    expect(wire.byteLength).toBeGreaterThan(0)
    const back = decodepeerwire(wire)
    expect(back).toEqual(message)
  })

  it('round-trips a large MESSAGE with zstd framing', () => {
    const message = {
      session: 's1',
      player: 'p1',
      id: 'i1',
      sender: 'snd',
      target: 'gadgetclientpatch',
      data: { blob: 'x'.repeat(200) },
    }
    const wire = encodepeerwire(message)
    expect(wire[0]).toBe(0x5a)
    expect(wire[1]).toBe(0x01) // zstd
    expect(decodepeerwire(wire)).toEqual(message)
  })
})
