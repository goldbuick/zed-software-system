import { BITMAP } from 'zss/gadget/data/bitmap'
import { MAYBE } from 'zss/mapping/types'
import { CATEGORY, COLLISION, WORD } from 'zss/words/types'

// constants

export const BOARD_WIDTH = 60
export const BOARD_HEIGHT = 25
export const BOARD_SIZE = BOARD_WIDTH * BOARD_HEIGHT
export const CHAR_RAY_MARGIN = 3
export const FIXED_DATE = new Date('1980/09/02')

/** Gadget-only sentinel: cardinal paths to a corner disagree; show undiscovered placeholder, never cache tint. */
export const CORNER_EXIT_DISPUTED = '__corner_exit_disputed__'

// enums

export enum BITMAP_KEYS {
  width,
  height,
  bits,
}

export enum BOARD_ELEMENT_KEYS {
  kind,
  id,
  x,
  y,
  /** Reserved wire slot 4; never emit; stripped on import. */
  lx,
  /** Reserved wire slot 5; never emit; stripped on import. */
  ly,
  code,
  name,
  char,
  color,
  bg,
  lightsteps,
  player,
  bucket,
  pushable,
  collision,
  breakable,
  /** Reserved wire slot; tickers live on board.tickers (never emit). */
  tickertext,
  /** Reserved wire slot; tickers live on board.tickers (never emit). */
  tickertime,
  p1,
  p2,
  p3,
  cycle,
  stepx,
  stepy,
  sender,
  arg,
  stopped,
  removed,
  party,
  group,
  lightx,
  lighty,
  item,
  p4,
  p5,
  p6,
  displaychar,
  displaycolor,
  displaybg,
  shootx,
  shooty,
  p7,
  p8,
  p9,
  p10,
  didfail,
  displayname,
  p11,
  p12,
  p13,
  p14,
  p15,
  p16,
  p17,
  p18,
  p19,
  p20,
}

export enum BOARD_KEYS {
  terrain,
  objects,
  isdark,
  over,
  under,
  exitnorth,
  exitsouth,
  exitwest,
  exiteast,
  timelimit,
  restartonzap,
  maxplayershots,
  b1,
  b2,
  b3,
  b4,
  b5,
  b6,
  b7,
  b8,
  b9,
  b10,
  charset,
  palette,
  currenttick,
}

export enum BOOK_KEYS {
  id,
  name,
  timestamp,
  activelist,
  pages,
  flags,
  token,
}

export enum CODE_PAGE_KEYS {
  id,
  code,
  board,
  object,
  terrain,
  charset,
  palette,
}

export enum CODE_PAGE_TYPE {
  ERROR,
  LOADER,
  BOARD,
  OBJECT,
  TERRAIN,
  CHARSET,
  PALETTE,
  TXT,
}

/** Login / spawn page names (not book pointers). */
export enum MEMORY_LABEL {
  TITLE = 'title',
  PLAYER = 'player',
}

// types

export type BOARD = {
  // specifics
  terrain: MAYBE<BOARD_ELEMENT>[]
  objects: Record<string, BOARD_ELEMENT>
  // stats
  isdark?: number
  startx?: number
  starty?: number
  // board displayed over/under this one (resolved by name across loaded books)
  over?: string
  under?: string
  facing?: number
  // camera / graphics are player flags only (not board stats)
  // control visuals
  charset?: string
  palette?: string
  // common stats
  exitnorth?: string
  exitsouth?: string
  exitwest?: string
  exiteast?: string
  timelimit?: number
  restartonzap?: number
  maxplayershots?: number
  // board params
  b1?: number | string
  b2?: number | string
  b3?: number | string
  b4?: number | string
  b5?: number | string
  b6?: number | string
  b7?: number | string
  b8?: number | string
  b9?: number | string
  b10?: number | string
  // runtime only
  id: string
  name: string
  named?: Record<string, Set<string | number>>
  distmaps?: Record<string, number[]>
  overboard?: string
  underboard?: string
  charsetpage?: string
  palettepage?: string
  exitnorthboard?: string
  exitsouthboard?: string
  exitwestboard?: string
  exiteastboard?: string
  tickqueue?: string[] // queue of object ids that need to be ticked
  drawqueue?: string[] // queue of object ids that need to be drawn
  drawlastfp?: Record<string, string> // post-tick draw fingerprints; keys match `memoryelementdrawreadid`
  drawlastxy?: Record<string, { x: number; y: number }> // last known cells for objects (ids); used when objects are removed
  drawallowids?: Set<string> // ids allowed for `:drawdisplay` next tick; undefined means full draw pass
  drawpendingids?: Set<string> // ids created mid-tick awaiting `:drawdisplay` before dirty update
  drawdirtycells?: number[] // expanded cell indices for partial tile upload
  drawneedfull?: boolean // force full draw next tick (e.g. palette swap); cleared after dirty update
  /** Runtime cell index -> object id for O(1) object-at-pt (not exported). */
  objectat?: Record<number, string>
  /** Mediapipe helper Peer id when #media attach turns board TV on. */
  mediaqueuehelperpeerid?: string
  /** Now-playing marquee label for board TV (synced from helper status). */
  mediaqueuenowplayingtitle?: string
  /** RoZZT CurrentTick for this board. Saved so cycle phase resumes. */
  currenttick?: number
  /**
   * Runtime-only board tickers.
   * Key = object id or terrain board index as decimal string.
   */
  tickers?: Record<string, BOARD_TICKER>
}

/** Runtime-only board ticker; key = object id or terrain index string. */
export type BOARD_TICKER = {
  text: string
  tickertime: number
  // display snapshot for prefix when the element is gone (#die)
  name?: string
  kind?: string
  char?: number
  color?: number
  bg?: number
}

export type BOARD_ELEMENT = {
  // this element is an instance of an element type
  kind?: string
  // objects only
  id?: string
  x?: number
  y?: number
  code?: string
  // this is a unique name for this instance
  name?: string
  // display
  char?: number
  color?: number
  bg?: number
  displaychar?: number
  displaycolor?: number
  displaybg?: number
  displayname?: string
  lightsteps?: number
  lightx?: number
  lighty?: number
  // interaction
  item?: number
  group?: string
  party?: string
  player?: string
  pushable?: number
  collision?: COLLISION
  breakable?: number
  // config
  p1?: number | string
  p2?: number | string
  p3?: number | string
  p4?: number | string
  p5?: number | string
  p6?: number | string
  p7?: number | string
  p8?: number | string
  p9?: number | string
  p10?: number | string
  p11?: number | string
  p12?: number | string
  p13?: number | string
  p14?: number | string
  p15?: number | string
  p16?: number | string
  p17?: number | string
  p18?: number | string
  p19?: number | string
  p20?: number | string
  cycle?: number
  stepx?: number
  stepy?: number
  shootx?: number
  shooty?: number
  didfail?: number
  // messages
  sender?: string
  arg?: any
  // cleanup
  removed?: number
  // runtime only
  category?: CATEGORY
  kinddata?: BOARD_ELEMENT
  /** Codepage id that produced kinddata; used for cheap freshness checks. */
  kindsourcepageid?: string
  /** NAME(element.kind) at resolve time; detects kind string changes without pick. */
  kindsourcekind?: string
  /** Codepage coderev stamped when kinddata was applied; avoids codepage reads. */
  kindsourcecoderev?: number
  /** Book timestamp of last successful `#push` displacement (once per tick). */
  pushedtick?: number
}

export type BOARD_ELEMENT_STAT = keyof BOARD_ELEMENT

export type BOOK = {
  id: string
  name: string
  token?: string // unique token
  timestamp: number
  activelist: string[]
  pages: CODE_PAGE[]
  flags: Record<string, BOOK_FLAGS>
  /** Runtime-only content generation for autosave wire cache (not BOOK_KEYS). */
  exportgen?: number
}

export type BOOK_FLAGS = Record<string, WORD>

export type CODE_PAGE = {
  id: string
  code: string
  /** Runtime-only; bumps when code changes for kinddata freshness. */
  coderev?: number
  stats?: CODE_PAGE_STATS
  board?: BOARD
  object?: BOARD_ELEMENT
  terrain?: BOARD_ELEMENT
  charset?: BITMAP
  palette?: BITMAP
}

export type CODE_PAGE_STATS = {
  type?: CODE_PAGE_TYPE
  name?: string
  [key: string]: WORD
}

export type CODE_PAGE_TYPE_MAP = {
  [CODE_PAGE_TYPE.ERROR]: string
  [CODE_PAGE_TYPE.LOADER]: string
  [CODE_PAGE_TYPE.TXT]: string
  [CODE_PAGE_TYPE.BOARD]: BOARD
  [CODE_PAGE_TYPE.OBJECT]: BOARD_ELEMENT
  [CODE_PAGE_TYPE.TERRAIN]: BOARD_ELEMENT
  [CODE_PAGE_TYPE.CHARSET]: BITMAP
  [CODE_PAGE_TYPE.PALETTE]: BITMAP
}

export type MAYBE_CODE_PAGE = MAYBE<CODE_PAGE>
