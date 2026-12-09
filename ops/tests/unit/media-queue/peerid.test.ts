import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  createinfohash,
  resolvemediapipepeerid,
  writempnetid,
} from 'ops/mediapipe/src/main/lib/peerid'

describe('helper peer id prefix', () => {
  let dir = ''
  let seedfile = ''

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mp-peerid-'))
    seedfile = path.join(dir, 'mp-netid')
  })

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('prefixes advertised PeerJS id with mp_ and leaves the seed file as uuid', () => {
    const seed = '11111111-1111-4111-8111-111111111111'
    writempnetid(seedfile, seed)
    const resolved = resolvemediapipepeerid(seedfile)
    expect(resolved.seed).toBe(seed)
    expect(resolved.peerid).toBe(`mp_${createinfohash(seed)}`)
    expect(fs.readFileSync(seedfile, 'utf8').trim()).toBe(seed)
  })

  it('prefixes MP_PEER_ID override when missing mp_', () => {
    const resolved = resolvemediapipepeerid(seedfile, 'plainid20charsxxxxxx')
    expect(resolved.seed).toBe('')
    expect(resolved.peerid).toBe('mp_plainid20charsxxxxxx')
  })

  it('does not double prefix an override that already starts with mp_', () => {
    const resolved = resolvemediapipepeerid(seedfile, 'mp_alreadyprefixed')
    expect(resolved.peerid).toBe('mp_alreadyprefixed')
  })
})
