import {
  ACTION_KEY_WIDTH,
  MIN_TOUCH_DOCK_COLS,
  PORTRAIT_EDITOR_DOCK_ROWS,
  PORTRAIT_TOUCH_DOCK_ROWS,
  TOUCH_SIDEBAR_COLS,
  actionrowkeyx,
  actionrowpitch,
  columnsidebaritemcell,
  readportraitsidebarlayout,
  readstickregions,
  readtouchscreenlayout,
} from 'zss/screens/touchui/layout'

const BASE = {
  saferows: 40,
  showtouchcontrols: true,
  hassidebar: false,
  editoropen: false,
}

describe('readtouchscreenlayout', () => {
  it('leaves desktop frames untouched', () => {
    expect(
      readtouchscreenlayout({
        ...BASE,
        totalcols: 120,
        totalrows: 40,
        showtouchcontrols: false,
      }),
    ).toEqual({
      rows: 40,
      dockx: 0,
      dockcols: 0,
      sidebarcols: 0,
      sidebarx: 0,
      dockrows: 0,
      dockrow: 0,
      showdockui: false,
      showactionrow: false,
      sticklayout: 'sidebyside',
    })
  })

  it('uses the full-width portrait dock when sidebar is empty', () => {
    const layout = readtouchscreenlayout({
      ...BASE,
      totalcols: 100,
      totalrows: 40,
    })
    expect(layout.dockcols).toBe(100)
    expect(layout.sidebarcols).toBe(0)
    expect(layout.dockx).toBe(0)
    expect(layout.dockrows).toBe(PORTRAIT_TOUCH_DOCK_ROWS)
    expect(layout.rows).toBe(40 - PORTRAIT_TOUCH_DOCK_ROWS)
    expect(layout.dockrow).toBe(layout.rows)
    expect(layout.showdockui).toBe(true)
    expect(layout.showactionrow).toBe(true)
    expect(layout.sticklayout).toBe('sidebyside')
  })

  it('splits touch left and sidebar right when hassidebar', () => {
    const layout = readtouchscreenlayout({
      ...BASE,
      totalcols: 48,
      totalrows: 70,
      saferows: 70,
      hassidebar: true,
    })
    expect(layout.sidebarcols).toBe(TOUCH_SIDEBAR_COLS)
    expect(layout.dockx).toBe(0)
    expect(layout.dockcols).toBe(48 - TOUCH_SIDEBAR_COLS)
    expect(layout.sidebarx).toBe(48 - TOUCH_SIDEBAR_COLS)
    expect(layout.sticklayout).toBe('sidebyside')
  })

  it('splits sidebar left and touch right when sidebarside is left', () => {
    const layout = readtouchscreenlayout({
      ...BASE,
      totalcols: 48,
      totalrows: 70,
      saferows: 70,
      hassidebar: true,
      sidebarside: 'left',
    })
    expect(layout.sidebarcols).toBe(TOUCH_SIDEBAR_COLS)
    expect(layout.dockcols).toBe(48 - TOUCH_SIDEBAR_COLS)
    expect(layout.dockx).toBe(TOUCH_SIDEBAR_COLS)
    expect(layout.sidebarx).toBe(0)
    expect(layout.sticklayout).toBe('sidebyside')
  })

  it('keeps full-width dock when too narrow to split', () => {
    const totalcols = TOUCH_SIDEBAR_COLS + MIN_TOUCH_DOCK_COLS - 1
    const layout = readtouchscreenlayout({
      ...BASE,
      totalcols,
      totalrows: 70,
      saferows: 70,
      hassidebar: true,
    })
    expect(layout.sidebarcols).toBe(0)
    expect(layout.dockcols).toBe(totalcols)
    expect(layout.dockx).toBe(0)
  })

  it('forces full-width dock, side-by-side sticks, and 15 rows when editor is open', () => {
    const layout = readtouchscreenlayout({
      ...BASE,
      totalcols: 48,
      totalrows: 70,
      saferows: 70,
      hassidebar: true,
      editoropen: true,
    })
    expect(layout.sidebarcols).toBe(0)
    expect(layout.dockcols).toBe(48)
    expect(layout.dockx).toBe(0)
    expect(layout.dockrows).toBe(PORTRAIT_EDITOR_DOCK_ROWS)
    expect(layout.rows).toBe(70 - PORTRAIT_EDITOR_DOCK_ROWS)
    expect(layout.sticklayout).toBe('sidebyside')
  })

  it('grows dock to cover soft keyboard and hides ActionRow', () => {
    const layout = readtouchscreenlayout({
      ...BASE,
      totalcols: 40,
      totalrows: 70,
      saferows: 40,
    })
    expect(layout.dockrows).toBe(30)
    expect(layout.rows).toBe(40)
    expect(layout.dockrow).toBe(40)
    expect(layout.showdockui).toBe(true)
    expect(layout.showactionrow).toBe(false)
  })

  it('matches keyboard height even when shorter than the default dock', () => {
    const layout = readtouchscreenlayout({
      ...BASE,
      totalcols: 40,
      totalrows: 70,
      saferows: 55,
    })
    expect(layout.dockrows).toBe(15)
    expect(layout.rows).toBe(55)
    expect(layout.showactionrow).toBe(false)
  })

  it('hides sidebar split while soft keyboard is open', () => {
    const layout = readtouchscreenlayout({
      ...BASE,
      totalcols: 48,
      totalrows: 70,
      saferows: 40,
      hassidebar: true,
    })
    expect(layout.sidebarcols).toBe(0)
    expect(layout.dockcols).toBe(48)
    expect(layout.showactionrow).toBe(false)
  })

  it('keeps the default dock when saferows matches the frame', () => {
    const layout = readtouchscreenlayout({
      ...BASE,
      totalcols: 40,
      totalrows: 70,
      saferows: 70,
    })
    expect(layout.dockrows).toBe(PORTRAIT_TOUCH_DOCK_ROWS)
    expect(layout.rows).toBe(70 - PORTRAIT_TOUCH_DOCK_ROWS)
    expect(layout.showdockui).toBe(true)
    expect(layout.showactionrow).toBe(true)
  })
})

describe('readportraitsidebarlayout', () => {
  it('uses a single dock-height column', () => {
    const layout = readportraitsidebarlayout({
      dockrows: PORTRAIT_TOUCH_DOCK_ROWS,
      linecount: 30,
      sidebarcols: TOUCH_SIDEBAR_COLS,
    })
    expect(layout.sidebarcols).toBe(TOUCH_SIDEBAR_COLS)
    expect(layout.sidebarrows).toBe(PORTRAIT_TOUCH_DOCK_ROWS)
    expect(layout.capacity).toBe(PORTRAIT_TOUCH_DOCK_ROWS)
  })

  it('returns empty when sidebarcols is zero', () => {
    expect(
      readportraitsidebarlayout({
        dockrows: PORTRAIT_TOUCH_DOCK_ROWS,
        linecount: 10,
        sidebarcols: 0,
      }).sidebarrows,
    ).toBe(0)
  })

  it('returns empty when sidebar is empty', () => {
    expect(
      readportraitsidebarlayout({
        dockrows: PORTRAIT_TOUCH_DOCK_ROWS,
        linecount: 0,
        sidebarcols: TOUCH_SIDEBAR_COLS,
      }).sidebarrows,
    ).toBe(0)
  })
})

describe('actionrowkeyx', () => {
  it('spans edge to edge', () => {
    const width = 28
    const count = 4
    expect(actionrowkeyx(width, count, 0)).toBe(0)
    expect(actionrowkeyx(width, count, count - 1)).toBe(
      width - ACTION_KEY_WIDTH,
    )
    expect(actionrowpitch(width, count)).toBeGreaterThanOrEqual(3)
  })
})

describe('columnsidebaritemcell', () => {
  it('places items column-major inside the fixed height', () => {
    expect(columnsidebaritemcell(0, 12)).toEqual({ col: 0, row: 0 })
    expect(columnsidebaritemcell(12, 12)).toEqual({ col: 1, row: 0 })
    expect(columnsidebaritemcell(24, 12).col).toBe(2)
  })
})

describe('readstickregions', () => {
  it('stacks equal full-region pads; labels stay at region left', () => {
    const regions = readstickregions({
      dockcols: 28,
      dockrows: PORTRAIT_TOUCH_DOCK_ROWS,
      sticklayout: 'stacked',
    })
    expect(regions).toBeDefined()
    expect(regions!.shoot.padrows).toBe(regions!.move.padrows)
    expect(regions!.shoot.padcols).toBe(28)
    expect(regions!.shoot.padx).toBe(0)
    expect(regions!.shoot.labelx).toBe(0)
    expect(regions!.move.pady).toBeGreaterThan(regions!.shoot.pady)
  })

  it('places full-width SHOOT left of MOVE', () => {
    const regions = readstickregions({
      dockcols: 40,
      dockrows: PORTRAIT_EDITOR_DOCK_ROWS,
      sticklayout: 'sidebyside',
    })
    expect(regions).toBeDefined()
    expect(regions!.shoot.padx).toBe(0)
    expect(regions!.move.padx).toBe(20)
    expect(regions!.shoot.padcols).toBe(20)
    expect(regions!.move.padcols).toBe(20)
    expect(regions!.shoot.labelx).toBe(0)
    expect(regions!.move.labelx).toBe(20)
  })
})
