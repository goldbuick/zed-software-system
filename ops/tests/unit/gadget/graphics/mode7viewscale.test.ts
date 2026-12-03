import { VIEWSCALE } from 'zss/gadget/data/types'
import {
  MODE7_Z_FAR,
  MODE7_Z_MID,
  MODE7_Z_NEAR,
  mode7viewscalefromcameraz,
} from 'zss/gadget/graphics/mode7viewscale'

describe('mode7viewscalefromcameraz', () => {
  it('matches VIEWSCALE at canonical Z stops', () => {
    expect(mode7viewscalefromcameraz(MODE7_Z_NEAR)).toBeCloseTo(
      VIEWSCALE.NEAR,
      6,
    )
    expect(mode7viewscalefromcameraz(MODE7_Z_MID)).toBeCloseTo(VIEWSCALE.MID, 6)
    expect(mode7viewscalefromcameraz(MODE7_Z_FAR)).toBeCloseTo(VIEWSCALE.FAR, 6)
  })

  it('interpolates between NEAR and MID Z', () => {
    const z = (MODE7_Z_NEAR + MODE7_Z_MID) * 0.5
    const t = (z - MODE7_Z_NEAR) / (MODE7_Z_MID - MODE7_Z_NEAR)
    const expected = VIEWSCALE.NEAR + t * (VIEWSCALE.MID - VIEWSCALE.NEAR)
    expect(mode7viewscalefromcameraz(z)).toBeCloseTo(expected, 6)
  })

  it('clamps Z outside stop range to scale at nearest stop', () => {
    expect(mode7viewscalefromcameraz(MODE7_Z_NEAR - 400)).toBeCloseTo(
      VIEWSCALE.NEAR,
      6,
    )
    expect(mode7viewscalefromcameraz(MODE7_Z_FAR + 400)).toBeCloseTo(
      VIEWSCALE.FAR,
      6,
    )
  })
})
