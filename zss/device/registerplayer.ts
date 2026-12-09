/** Current login player id — no register device / UI imports. */

let myplayerid = ''
/** Whose gadget (scroll + sidebar + camera) is painted. Defaults with login. */
let displayplayerid = ''

export function registerwriteplayer(player: string) {
  myplayerid = player
  displayplayerid = player
}

export function registerreadplayer() {
  return myplayerid
}

export function registerwritedisplayplayer(player: string) {
  displayplayerid = player
}

export function registerreaddisplayplayer() {
  return displayplayerid || myplayerid
}
