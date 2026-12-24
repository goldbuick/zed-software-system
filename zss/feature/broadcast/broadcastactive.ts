/** Worker-safe broadcast session flag (no bridge.ts / React imports). */

let broadcastactive = false
const listeners = new Set<() => void>()

export function subscribebroadcastactive(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function notifybroadcastactive(): void {
  for (const listener of listeners) {
    listener()
  }
}

export function setbroadcastactive(active: boolean) {
  if (broadcastactive === active) {
    return
  }
  broadcastactive = active
  notifybroadcastactive()
}

export function readbroadcastactive(): boolean {
  return broadcastactive
}
