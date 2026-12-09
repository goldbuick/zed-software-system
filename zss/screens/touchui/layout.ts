/** Bottom control band height in portrait (chars). */
export const PORTRAIT_TOUCH_DOCK_ROWS = 25

/** Shorter dock while the code editor is open (chars). */
export const PORTRAIT_EDITOR_DOCK_ROWS = 15

/** Stats sidebar width (chars); matches screenui SIDEBAR_SIZE. */
export const TOUCH_SIDEBAR_COLS = 20

/** Minimum touch dock width beside a left sidebar (chars). */
export const MIN_TOUCH_DOCK_COLS = 18

/** Fixed height of each portrait stats column (chars). Legacy under-board band. */
export const PORTRAIT_SIDEBAR_ROWS = 12

/**
 * Portrait dock rows reserved above stick plane (two 3-tall key rows + gap).
 * Was 5 for a single action row.
 */
export const PORTRAIT_DOCK_STICK_TOP = 8

/**
 * Vertical pitch between action key rows (chars).
 * ToggleKey is 3 tall; must be >= 3 so rows do not overlap.
 */
export const ACTION_ROW_ROW_PITCH = 4

/** Default horizontal pitch between key left edges. */
export const ACTION_KEY_PITCH = 6

/** Approximate key glyph width used when fitting pitch. */
export const ACTION_KEY_WIDTH = 5

/** Minimum game / editor frame rows while the dock is present. */
export const MIN_TOUCH_CONTENT_ROWS = 10

export type TOUCH_STICK_LAYOUT = 'stacked' | 'sidebyside'

export type TOUCH_SCREEN_LAYOUT = {
  /** Game frame rows (full width). */
  rows: number
  /** Left inset of the touch dock (0 = touch on left; sidebar on right). */
  dockx: number
  /** Touch dock width in chars. */
  dockcols: number
  /** Sidebar column width when split; 0 when full-width dock. */
  sidebarcols: number
  /** Left edge of the sidebar column when split; 0 when none. */
  sidebarx: number
  dockrows: number
  /** Dock top in chars from the frame top. */
  dockrow: number
  /** Render dock chrome / touchpads when touch controls are on. */
  showdockui: boolean
  /** Render ActionRow; false while soft keyboard is open. */
  showactionrow: boolean
  /** Stick orientation: play stacked, editor side-by-side. */
  sticklayout: TOUCH_STICK_LAYOUT
}

export type PORTRAIT_SIDEBAR_LAYOUT = {
  sidebarcols: number
  sidebarrows: number
  capacity: number
}

/**
 * Left edge of key `index` in an edge-to-edge row.
 * First key at 0; last key flush to `width - ACTION_KEY_WIDTH`.
 */
export function actionrowkeyx(
  width: number,
  keycount: number,
  index: number,
): number {
  if (keycount <= 1 || index <= 0) {
    return 0
  }
  const span = Math.max(0, width - ACTION_KEY_WIDTH)
  return Math.round((index * span) / (keycount - 1))
}

/** Average pitch for tests / legacy callers (edge-to-edge span / gaps). */
export function actionrowpitch(width: number, keycount: number): number {
  if (keycount <= 1) {
    return ACTION_KEY_PITCH
  }
  return Math.max(3, Math.floor((width - ACTION_KEY_WIDTH) / (keycount - 1)))
}

/** Char width of a full edge-to-edge action key row (always `width` when keys fit). */
export function actionrowwidth(width: number, keycount: number): number {
  if (keycount <= 0) {
    return 0
  }
  if (keycount === 1) {
    return Math.min(ACTION_KEY_WIDTH, width)
  }
  return width
}

/** @deprecated Prefer actionrowwidth(dockwidth, n). Kept for call sites. */
export const ACTION_ROW_WIDTH = ACTION_KEY_WIDTH + ACTION_KEY_PITCH * 5

/** Touch is portrait-only (landscape is covered by RotatePortrait). */
export function readtouchscreenlayout(args: {
  totalcols: number
  totalrows: number
  /** Visible rows above the soft keyboard (visualViewport). */
  saferows: number
  showtouchcontrols: boolean
  /** True when gadget sidebar has content and editor is closed. */
  hassidebar?: boolean
  /** Editor open forces full-width dock + side-by-side sticks. */
  editoropen?: boolean
  /** Which column holds the stats sidebar when split (default right). */
  sidebarside?: 'left' | 'right'
}): TOUCH_SCREEN_LAYOUT {
  const {
    totalcols,
    totalrows,
    saferows,
    showtouchcontrols,
    hassidebar = false,
    editoropen = false,
    sidebarside = 'right',
  } = args
  if (!showtouchcontrols) {
    return {
      rows: totalrows,
      dockx: 0,
      dockcols: 0,
      sidebarcols: 0,
      sidebarx: 0,
      dockrows: 0,
      dockrow: 0,
      showdockui: false,
      showactionrow: false,
      sticklayout: 'sidebyside',
    }
  }
  const keyboardrows = Math.max(0, totalrows - saferows)
  const maxdock = Math.max(0, totalrows - MIN_TOUCH_CONTENT_ROWS)
  const mindock = editoropen
    ? PORTRAIT_EDITOR_DOCK_ROWS
    : PORTRAIT_TOUCH_DOCK_ROWS
  // Soft keyboard open: dock height tracks keyboard exactly (do not inflate to
  // mindock — that left a tall purple band above the keys). Closed: default dock.
  const dockrows =
    keyboardrows > 0
      ? Math.min(keyboardrows, maxdock)
      : Math.min(mindock, maxdock)
  const rows = totalrows - dockrows
  // Soft keyboard: no sidebar split (same gate as ActionRow).
  const cansplit =
    keyboardrows === 0 &&
    !editoropen &&
    hassidebar &&
    totalcols >= TOUCH_SIDEBAR_COLS + MIN_TOUCH_DOCK_COLS
  const sidebarcols = cansplit ? TOUCH_SIDEBAR_COLS : 0
  const dockcols = totalcols - sidebarcols
  // sidebarside right: touch dock left, sidebar right (default).
  // sidebarside left: sidebar left, touch dock right.
  const sidebarleft = sidebarcols > 0 && sidebarside === 'left'
  return {
    rows,
    dockx: sidebarleft ? sidebarcols : 0,
    dockcols,
    sidebarcols,
    sidebarx: sidebarcols > 0 ? (sidebarleft ? 0 : dockcols) : 0,
    dockrows,
    dockrow: rows,
    showdockui: true,
    showactionrow: keyboardrows === 0,
    // Play + editor both use side-by-side for now (evaluate vs stacked).
    sticklayout: 'sidebyside',
  }
}

/**
 * Single left-column sidebar inside the portrait dock band.
 * Height matches dockrows; no under-board carve.
 */
export function readportraitsidebarlayout(args: {
  dockrows: number
  linecount: number
  sidebarcols: number
}): PORTRAIT_SIDEBAR_LAYOUT {
  const { dockrows, linecount, sidebarcols } = args
  const empty: PORTRAIT_SIDEBAR_LAYOUT = {
    sidebarcols: 0,
    sidebarrows: 0,
    capacity: 0,
  }
  if (linecount <= 0 || sidebarcols <= 0 || dockrows <= 0) {
    return empty
  }
  return {
    sidebarcols,
    sidebarrows: dockrows,
    capacity: dockrows,
  }
}

/** Column-major cell for sidebar item index i inside fixed-height columns. */
export function columnsidebaritemcell(
  index: number,
  columnrows: number,
): { col: number; row: number } {
  return {
    col: Math.floor(index / columnrows),
    row: index % columnrows,
  }
}

export type STICK_REGION = {
  /** Char column for vertical MOVE/SHOOT label (region left). */
  labelx: number
  /** DOM pad rect in dock-local char cells. */
  padx: number
  pady: number
  padcols: number
  padrows: number
}

export type STICK_REGIONS = {
  move: STICK_REGION
  shoot: STICK_REGION
}

/**
 * Full-region stick pad; vertical label column at region left (does not shift pad x).
 */
function regionstick(
  regionx: number,
  regiony: number,
  regioncols: number,
  regionrows: number,
): STICK_REGION | undefined {
  if (regioncols <= 0 || regionrows <= 0) {
    return undefined
  }
  return {
    labelx: regionx,
    padx: regionx,
    pady: regiony,
    padcols: regioncols,
    padrows: regionrows,
  }
}

/**
 * Stick label + pad geometry in dock-local chars.
 * Pads fill each equal region; vertical labels use labelx at the region left
 * without shrinking or shifting the pad.
 */
export function readstickregions(args: {
  dockcols: number
  dockrows: number
  sticklayout: TOUCH_STICK_LAYOUT
}): STICK_REGIONS | undefined {
  const { dockcols, dockrows, sticklayout } = args
  const sticktop = PORTRAIT_DOCK_STICK_TOP
  const stickrows = dockrows - sticktop
  if (dockcols <= 0 || stickrows <= 0) {
    return undefined
  }

  if (sticklayout === 'sidebyside') {
    // Equal halves; SHOOT left, MOVE right (odd leftover col unused on the right)
    const half = Math.floor(dockcols * 0.5)
    const shoot = regionstick(0, sticktop, half, stickrows)
    const move = regionstick(half, sticktop, half, stickrows)
    if (!shoot || !move) {
      return undefined
    }
    return { shoot, move }
  }

  // stacked: SHOOT above, MOVE below — equal heights (odd leftover row unused)
  const half = Math.floor(stickrows * 0.5)
  const shoot = regionstick(0, sticktop, dockcols, half)
  const move = regionstick(0, sticktop + half, dockcols, half)
  if (!shoot || !move) {
    return undefined
  }
  return { shoot, move }
}
