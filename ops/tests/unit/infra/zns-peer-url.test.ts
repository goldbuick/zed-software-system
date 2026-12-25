import {
  normalizebytesvalue,
  resolvepairkind,
  znssetvaluekind,
} from '../../../infra/zns-pair-kind.js'
import {
  buildapireadpeerbody,
  buildpeerjoinlocation,
} from '../../../infra/zns-peer-url.js'

describe('buildpeerjoinlocation', () => {
  it('builds JOIN_ORIGIN join hash Location', () => {
    expect(buildpeerjoinlocation('https://zed.cafe', 'PeerId_99')).toBe(
      'https://zed.cafe/join/#PeerId_99',
    )
  })

  it('strips trailing slashes on JOIN_ORIGIN', () => {
    expect(buildpeerjoinlocation('https://zed.cafe/', 'abc123')).toBe(
      'https://zed.cafe/join/#abc123',
    )
  })
})

describe('buildapireadpeerbody', () => {
  it('returns raw peer id value for /api/read', () => {
    expect(
      buildapireadpeerbody('peer', {
        stored: 'HostPeer_1',
        metadata: { kind: 'peer' },
      }),
    ).toEqual({
      success: true,
      key: 'peer',
      value: 'HostPeer_1',
      metadata: { kind: 'peer' },
    })
  })
})

describe('zns pair kinds', () => {
  it('accepts peer ids and bytes hashes on set', () => {
    expect(znssetvaluekind('peer', 'HostPeer_1')).toEqual({
      kind: 'peer',
      value: 'HostPeer_1',
    })
    expect(znssetvaluekind('home', 'abcd1234')).toEqual({
      kind: 'bytes',
      value: 'abcd1234',
    })
    expect(
      znssetvaluekind('home', 'https://bytes.zed.cafe/abcd1234'),
    ).toEqual({
      kind: 'bytes',
      value: 'abcd1234',
    })
  })

  it('rejects text writes', () => {
    expect(znssetvaluekind('cliscroll', '# cli help')).toBeUndefined()
    expect(znssetvaluekind('notes', '@txt notes\nhello')).toBeUndefined()
    expect(normalizebytesvalue('# markdown')).toBeNull()
  })

  it('treats leftover text as not a valid kind', () => {
    expect(resolvepairkind('cliscroll', '# cli help')).toBeUndefined()
    expect(resolvepairkind('peer', 'HostPeer_1')).toBe('peer')
    expect(resolvepairkind('home', 'abcd1234')).toBe('bytes')
    expect(resolvepairkind('peer', 'no')).toBeUndefined()
  })
})

