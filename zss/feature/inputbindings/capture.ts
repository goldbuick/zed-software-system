import type { ACTION_ID } from 'zss/feature/inputbindings/schema'

export type CAPTURE_STATE = {
  action: ACTION_ID
  /** When capturing a pad button for a game action. */
  padid?: string
  player: string
}

let capture: CAPTURE_STATE | undefined

export function isinputcapturearmed(): boolean {
  return capture !== undefined
}

export function readinputcapture(): CAPTURE_STATE | undefined {
  return capture
}

export function arminputcapture(
  action: ACTION_ID,
  player: string,
  padid?: string,
): void {
  capture = { action, player, padid }
}

export function clearinputcapture(): void {
  capture = undefined
}
