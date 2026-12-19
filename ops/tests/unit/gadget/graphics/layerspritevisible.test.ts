import { layerspritevisible } from 'zss/gadget/graphics/layerspritevisible'

describe('layerspritevisible', () => {
  const player = { pid: 'pid_host' }
  const object = { pid: undefined }

  it('keeps player sprites when layers are passed for a split pane', () => {
    expect(layerspritevisible(player)).toBe(true)
    expect(layerspritevisible(player, false)).toBe(true)
  })

  it('hides player sprites only when hideplayer is set (exit preview)', () => {
    expect(layerspritevisible(player, true)).toBe(false)
  })

  it('keeps non-player object sprites in both modes', () => {
    expect(layerspritevisible(object)).toBe(true)
    expect(layerspritevisible(object, true)).toBe(true)
  })
})
