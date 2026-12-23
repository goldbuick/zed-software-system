// collection of enums and consts

import { isstring } from 'zss/mapping/types'

export enum COLOR {
  BLACK,
  DKBLUE,
  DKGREEN,
  DKCYAN,
  DKRED,
  DKPURPLE,
  DKYELLOW,
  LTGRAY,
  DKGRAY,
  BLUE,
  GREEN,
  CYAN,
  RED,
  PURPLE,
  YELLOW,
  WHITE,
  ONBLACK,
  ONDKBLUE,
  ONDKGREEN,
  ONDKCYAN,
  ONDKRED,
  ONDKPURPLE,
  ONDKYELLOW,
  ONLTGRAY,
  ONDKGRAY,
  ONBLUE,
  ONGREEN,
  ONCYAN,
  ONRED,
  ONPURPLE,
  ONYELLOW,
  ONWHITE,
  // special bg colors
  ONCLEAR,
  // blink fg colors
  BLBLACK,
  BLDKBLUE,
  BLDKGREEN,
  BLDKCYAN,
  BLDKRED,
  BLDKPURPLE,
  BLDKYELLOW,
  BLLTGRAY,
  BLDKGRAY,
  BLBLUE,
  BLGREEN,
  BLCYAN,
  BLRED,
  BLPURPLE,
  BLYELLOW,
  BLWHITE,
}

export enum COLLISION {
  ISWALK,
  ISSOLID,
  ISSWIM,
  ISBULLET,
  ISGHOST,
}

export enum CATEGORY {
  ISTERRAIN,
  ISOBJECT,
}

export enum DIR {
  IDLE,
  NORTH,
  SOUTH,
  WEST,
  EAST,
  BY,
  AT,
  FLOW,
  SEEK,
  RNDNS,
  RNDNE,
  RND,
  // modifiers
  CW,
  CCW,
  OPP,
  RNDP,
  // pathfinding
  AWAY,
  TOWARD,
  FIND,
  FLEE,
  // combinations
  TO,
  // layer specifiers
  MID,
  OVER,
  UNDER, // Weave-style: tile under a stat on the same board
  // multi-target specifiers
  WITHIN,
  AWAYBY,
  ELEMENTS,
  // multi-target sequences
  SELECT,
  FLOOD,
  INBEAM,
  /** Absolute inclusive AABB; fills EVAL_DIR.targets */
  INRECT,
}

export enum STAT_TYPE {
  LOADER, // @board title - this is a type + name stat
  BOARD,
  OBJECT,
  TERRAIN,
  CHARSET,
  PALETTE,
  TXT, //       @txt notes - plain text notes codepage
  //            all subsequent @ are key -> value paris
  CONST, //     @char 2 - @cycle 1 - the first @ is name,
  RANGE, //     @gooble range R HUH; help text for stat
  SELECT, //    @foup sl A B C
  NUMBER, //    @foup number 0 100
  TEXT, //      @gumple text
  DIR, //       @step dir;step - cycle north/south/west/east
  HOTKEY, //    @gorp hotkey g - we can associate hotkeys with objects
  COPYIT, //    only useful in hyperlinks, used to copy into the clipboard
  OPENIT, //    only useful in hyperlinks, used to open a url in a new tab
  VIEWIT, //    only useful in hyperlinks, used to view a given url
  RUNIT, //     only useful in hyperlinks, used to quick open the terminal with the given text
  //            used in inspector
  ZSSEDIT, //   @code zssedit, affords the user to write local code
  CHAREDIT, //  @char charedit, affords the user to pick char
  COLOREDIT, // @color coloredit, affords the user to pick a color
}

export type STAT = {
  type: STAT_TYPE
  values: string[]
}

// Argument type enum for command/readargs DSL (ARG_TYPE_MAP and readargs live in reader.ts)
export enum ARG_TYPE {
  COLOR,
  KIND,
  GROUP,
  DIR,
  NAME,
  NUMBER,
  STRING,
  NUMBER_OR_NAME,
  NUMBER_OR_STRING,
  COLOR_OR_GROUP,
  MAYBE_KIND,
  MAYBE_GROUP,
  MAYBE_NAME,
  MAYBE_NUMBER,
  MAYBE_STRING,
  MAYBE_NUMBER_OR_NAME,
  MAYBE_NUMBER_OR_STRING,
  ANY,
  ANY_VALUE,
}

export type PT = { x: number; y: number }
export type WORD = string | number | undefined | WORD[]
export type WORD_RESULT = 0 | 1

export function NAME(name: any) {
  return isstring(name) ? name.toLowerCase().trim() : ''
}
