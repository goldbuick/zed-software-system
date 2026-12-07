/** Session-level mediapipe bind (host MAIN). */

let boundpeerid = ''
let streaming = false
let cookiesbrowser = ''
let cachebytes = 0

export function mediapipereadboundpeerid(): string {
  return boundpeerid
}

export function mediapipewriteboundpeerid(peerid: string): void {
  boundpeerid = String(peerid || '').trim()
}

export function mediapipeclearboundpeerid(): void {
  boundpeerid = ''
  cookiesbrowser = ''
  cachebytes = 0
  streaming = false
}

export function mediapipeisbound(): boolean {
  return boundpeerid.length > 0
}

export function mediapipereadstreaming(): boolean {
  return streaming
}

export function mediapipewritestreaming(value: boolean): void {
  streaming = value
}

export function mediapipereadcookiesbrowser(): string {
  return cookiesbrowser
}

export function mediapipereadcachebytes(): number {
  return cachebytes
}

export function mediapipewritesettings(opts: {
  cookiesbrowser?: string
  cachebytes?: number
}): void {
  if (opts.cookiesbrowser !== undefined) {
    cookiesbrowser = String(opts.cookiesbrowser || '').trim()
  }
  if (opts.cachebytes !== undefined) {
    const next = Number(opts.cachebytes)
    cachebytes = Number.isFinite(next) && next > 0 ? next : 0
  }
}
