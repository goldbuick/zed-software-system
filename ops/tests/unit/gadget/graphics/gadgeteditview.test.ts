import { gadgeteditview } from 'zss/gadget/graphics/gadgeteditview'

const layers = ['standing']
const over = ['over']
const under = ['under']

describe('gadgeteditview', () => {
  it('keeps the standing board in the main view for mid and over', () => {
    const editboards = ['mid', 'over', undefined]
    for (let i = 0; i < editboards.length; ++i) {
      const view = gadgeteditview(editboards[i], layers, over, under)
      expect(view.main).toBe(layers)
      expect(view.mainfrom).toBe('layers')
      expect(view.inset).toBe(under)
      expect(view.insetfrom).toBe('under')
      expect(view.over).toBe(over)
      expect(view.showover).toBe(true)
      expect(view.showexits).toBe(true)
    }
  })

  it('promotes the under board into the main view', () => {
    const view = gadgeteditview('under', layers, over, under)
    expect(view.main).toBe(under)
    expect(view.mainfrom).toBe('under')
    expect(view.inset).toBe(layers)
    expect(view.insetfrom).toBe('layers')
    expect(view.over).toEqual([])
    expect(view.showover).toBe(false)
    expect(view.showexits).toBe(false)
  })
})
