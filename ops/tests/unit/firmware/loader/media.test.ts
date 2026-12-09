import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { LOADER_FIRMWARE } from 'zss/firmware/loader'

describe('loader media.ts', () => {
  it('registers loader-only #watch <name> <url> via mediasubmiturl', () => {
    const src = readFileSync(
      join(process.cwd(), 'zss/firmware/loader/media.ts'),
      'utf8',
    )
    expect(src).toContain('usage: #watch <name> <url>')
    expect(src).toContain('mediasubmiturl')
    expect(src).toContain('memoryreadoperator')
    expect(src).toContain("memorycanruncommand(player, 'media')")
    expect(src).toContain('displayname')
  })

  it('wires #media and #watch into LOADER_FIRMWARE', () => {
    expect(LOADER_FIRMWARE.getcommand('media')).toBeTruthy()
    expect(LOADER_FIRMWARE.getcommand('watch')).toBeTruthy()
  })
})
