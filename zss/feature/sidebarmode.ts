import { durableget, durableset } from 'zss/feature/durable'
import { type SIDEBAR_MODE, useDeviceData } from 'zss/gadget/device'

export type { SIDEBAR_MODE }

export const SIDEBAR_MODE_KEY = 'sidebarmode'

export function defaultsidebarmode(): SIDEBAR_MODE {
  return 'cycle'
}

export function validatesidebarmode(raw: unknown): SIDEBAR_MODE {
  if (raw === 'cycle' || raw === 'split') {
    return raw
  }
  return defaultsidebarmode()
}

export async function persistsidebarmode(mode: SIDEBAR_MODE): Promise<void> {
  await durableset(SIDEBAR_MODE_KEY, mode)
}

/** Load durable sidebar mode into useDeviceData. */
export async function hydratesidebarmode(): Promise<void> {
  const stored = await durableget<unknown>(SIDEBAR_MODE_KEY)
  const mode = validatesidebarmode(stored)
  useDeviceData.setState({ sidebarmode: mode })
}

/** Write sidebar mode, update device state, persist. */
export function writesidebarmode(mode: SIDEBAR_MODE): void {
  useDeviceData.setState({ sidebarmode: mode })
  void persistsidebarmode(mode).catch(() => {})
}

/** Flip cycle <-> split and persist. Returns the new mode. */
export function togglesidebarmode(): SIDEBAR_MODE {
  const current = useDeviceData.getState().sidebarmode
  const next: SIDEBAR_MODE = current === 'cycle' ? 'split' : 'cycle'
  writesidebarmode(next)
  return next
}

export function readsidebarmode(): SIDEBAR_MODE {
  return useDeviceData.getState().sidebarmode
}

/** The mode named in the "hold Select" hint (the other mode). */
export function sidebarmodeother(
  mode: SIDEBAR_MODE = readsidebarmode(),
): SIDEBAR_MODE {
  return mode === 'cycle' ? 'split' : 'cycle'
}
