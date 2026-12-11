import { RUNTIME } from 'zss/config'
import { MODE7_TILT_NEAR } from 'zss/gadget/graphics/mode7viewscale'
import {
  INSPECTOR_MARK_BLOCK,
  INSPECTOR_MARK_RING_ALPHA,
  inspectormarkbasez,
  inspectormarkfillz,
  inspectormarkis3d,
  inspectormarkpartial,
  inspectormarkpickmargin,
  inspectormarkprojectstofloor,
  inspectormarksolid,
  inspectormarktopz,
  rayplanez,
  solidmarkchars,
} from 'zss/screens/inspector/inspectormark'

describe('inspectormark', () => {
  it('uses the solid volume in every mode', () => {
    for (const mode of ['flat', 'iso', 'mode7', 'fpv']) {
      expect(inspectormarkis3d(mode)).toBe(true)
      expect(inspectormarksolid(mode)).toBe(true)
    }
    expect(inspectormarkpartial('iso')).toBe(1)
    expect(inspectormarkpartial('flat')).toBe(0.25)
    expect(inspectormarkpartial('mode7')).toBe(0.25)
    expect(inspectormarkpartial('fpv')).toBe(2)
    expect(INSPECTOR_MARK_RING_ALPHA).toBe(0.5)
  })

  it('plants iso and mode7 pillars on the floor under the inspector stack', () => {
    expect(inspectormarkbasez('iso', 20)).toBe(-20)
    expect(inspectormarkbasez('mode7', 12)).toBe(-12)
  })

  it('plants fpv pillars on the wall base', () => {
    expect(inspectormarkbasez('fpv', 0.25)).toBeCloseTo(0.25)
  })

  it('lifts iso to one cell and fpv to two', () => {
    const height = RUNTIME.DRAW_CHAR_HEIGHT()
    expect(inspectormarktopz('mode7', 12)).toBe(-12 + height * 0.25)
    expect(inspectormarktopz('iso', 12)).toBe(-12 + height)
    expect(inspectormarktopz('flat', 40)).toBe(-40 + height * 0.25)
    expect(inspectormarktopz('fpv', 0.25)).toBeCloseTo(0.25 + height * 2)
    expect(inspectormarkfillz('mode7', 12)).toBeCloseTo(-11.85)
    expect(inspectormarkfillz('iso', 20)).toBeCloseTo(-19.85)
    expect(inspectormarkfillz('flat', 40)).toBeCloseTo(-39.85)
    expect(inspectormarkfillz('fpv', 0.25)).toBeCloseTo(0.4)
    expect(solidmarkchars([218, 0, 196])).toEqual([
      INSPECTOR_MARK_BLOCK,
      0,
      INSPECTOR_MARK_BLOCK,
    ])
  })

  it('extends the pick sheet on every side in every mode', () => {
    const stackz = 28 * Math.SQRT2
    const pad = stackz * Math.tan(MODE7_TILT_NEAR)
    for (const mode of ['flat', 'iso', 'mode7', 'fpv']) {
      const margin = inspectormarkpickmargin(mode, stackz)
      expect(margin.minx).toBeCloseTo(-pad)
      expect(margin.miny).toBeCloseTo(-pad)
      expect(margin.maxx).toBeCloseTo(pad)
      expect(margin.maxy).toBeCloseTo(pad)
    }
  })

  it('projects iso and mode7 clicks onto the floor', () => {
    expect(inspectormarkprojectstofloor('mode7')).toBe(true)
    expect(inspectormarkprojectstofloor('iso')).toBe(true)
    expect(inspectormarkprojectstofloor('fpv')).toBe(false)
    expect(inspectormarkprojectstofloor('flat')).toBe(false)
  })

  it('shifts a raised hit onto the floor along the ray', () => {
    const hit = rayplanez(8, 0, 20, 0, 2, -1, 0)
    expect(hit).toEqual({ x: 8, y: 40 })
  })

  it('ignores a ray that runs away from the floor', () => {
    expect(rayplanez(0, 0, 5, 0, 0, 1, 0)).toBeUndefined()
  })

})
