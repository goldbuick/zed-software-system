import { panescreenscissor } from 'zss/gadget/graphics/panescreenscissor'

describe('panescreenscissor', () => {
  it('maps a full-view NDC rect onto the drawing buffer', () => {
    expect(panescreenscissor(-1, -1, 1, 1, 800, 600)).toEqual({
      x: 0,
      y: 0,
      width: 800,
      height: 600,
    })
  })

  it('maps a left split pane and keeps the gutter outside', () => {
    const rect = panescreenscissor(-1, -1, 0, 1, 800, 600)
    expect(rect.x).toBe(0)
    expect(rect.y).toBe(0)
    expect(rect.width).toBe(400)
    expect(rect.height).toBe(600)
  })
})
