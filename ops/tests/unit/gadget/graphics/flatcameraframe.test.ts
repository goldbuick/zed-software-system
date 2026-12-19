import { Group, OrthographicCamera, Vector3 } from 'three'
import { VIEWSCALE } from 'zss/gadget/data/types'
import {
  emptygadgetstate,
  useGadgetClient,
} from 'zss/gadget/data/zustandstores'
import { flatcameratargetfocus } from 'zss/gadget/graphics/flatcamerabounds'
import { stepflatcamera } from 'zss/gadget/graphics/flatcameraframe'
import { PANVIEW_IDLE } from 'zss/gadget/graphics/panviewsync'
import { BOARD_HEIGHT, BOARD_WIDTH } from 'zss/memory/types'

const DRAW_W = 8
const DRAW_H = 16
const VIEW_W = 80
const VIEW_H = 400
const ANIMATED_SCALE = 2
const FOCUS_X = 30
const FOCUS_Y = 12

describe('stepflatcamera', () => {
  afterEach(() => {
    useGadgetClient.setState({ gadget: emptygadgetstate() })
  })

  it('places the corner from the zoom group scale while focus uses the destination viewscale', () => {
    const gadget = {
      ...emptygadgetstate(),
      board: 'board-b',
      control: {
        width: BOARD_WIDTH,
        height: BOARD_HEIGHT,
        focusx: FOCUS_X,
        focusy: FOCUS_Y,
        viewscale: VIEWSCALE.FAR,
        graphics: 'flat' as const,
        facing: 0,
      },
    }
    useGadgetClient.setState({ gadget })

    const camera = new OrthographicCamera()
    camera.userData = {
      focusx: FOCUS_X,
      focusy: FOCUS_Y,
      lfocusx: FOCUS_X,
      lfocusy: FOCUS_Y,
      currentboard: 'board-a',
      boardgridx: 0,
      boardgridy: 0,
      panphase: false,
      focussmooth: 0.05,
    }
    const zoom = new Group()
    zoom.scale.setScalar(ANIMATED_SCALE)
    const corner = new Group()
    const under = new Group()
    const liveboard = new Group()

    stepflatcamera({
      camera,
      zoom,
      corner,
      under,
      liveboard,
      looktarget: new Vector3(),
      delta: 0,
      viewwidth: VIEW_W,
      viewheight: VIEW_H,
      drawwidth: DRAW_W,
      drawheight: DRAW_H,
      boarddrawwidth: BOARD_WIDTH * DRAW_W,
      boarddrawheight: BOARD_HEIGHT * DRAW_H,
      centerx: VIEW_W * -0.5,
      centery: VIEW_H * -0.5,
      width: 10,
      height: 25,
      panviewref: { current: { ...PANVIEW_IDLE } },
      setpanview: () => {},
      setexitpreviewepoch: () => {},
      gadget,
    })

    const { tfocusx, tfocusy } = flatcameratargetfocus({
      viewwidth: VIEW_W,
      viewheight: VIEW_H,
      drawwidth: DRAW_W,
      drawheight: DRAW_H,
      viewscale: VIEWSCALE.FAR,
      boardwidth: BOARD_WIDTH,
      boardheight: BOARD_HEIGHT,
      controlfocusx: FOCUS_X,
      controlfocusy: FOCUS_Y,
    })
    const fx = (tfocusx + 0.5) * DRAW_W
    const fy = (tfocusy + 0.5) * DRAW_H
    const centerx = VIEW_W * -0.5
    const centery = VIEW_H * -0.5

    expect(zoom.scale.x).toBe(ANIMATED_SCALE)
    expect(corner.position.x).toBeCloseTo(-centerx / ANIMATED_SCALE - fx)
    expect(corner.position.y).toBeCloseTo(-centery / ANIMATED_SCALE - fy)
    expect(corner.position.x).not.toBeCloseTo(-centerx / VIEWSCALE.FAR - fx)
  })
})
