import { durableget, durableset } from 'zss/feature/durable'
import {
  type TOUCH_SIDEBAR_SIDE,
  useDeviceData,
} from 'zss/gadget/device'

export const TOUCH_SIDEBAR_SIDE_KEY = 'touchsidebarside'

export function defaulttouchsidebarside(): TOUCH_SIDEBAR_SIDE {
  return 'right'
}

export function validatetouchsidebarside(raw: unknown): TOUCH_SIDEBAR_SIDE {
  if (raw === 'left' || raw === 'right') {
    return raw
  }
  return defaulttouchsidebarside()
}

export async function persisttouchsidebarside(
  side: TOUCH_SIDEBAR_SIDE,
): Promise<void> {
  await durableset(TOUCH_SIDEBAR_SIDE_KEY, side)
}

/** Load durable sidebar side into useDeviceData. */
export async function hydratetouchsidebarside(): Promise<void> {
  const stored = await durableget<unknown>(TOUCH_SIDEBAR_SIDE_KEY)
  const side = validatetouchsidebarside(stored)
  useDeviceData.setState({ touchsidebarside: side })
}

/** Write sidebar side, update device state, persist. */
export function writetouchsidebarside(side: TOUCH_SIDEBAR_SIDE): void {
  useDeviceData.setState({ touchsidebarside: side })
  void persisttouchsidebarside(side).catch(() => {})
}

/** Flip left <-> right and persist. */
export function toggletouchsidebarside(): void {
  const current = useDeviceData.getState().touchsidebarside
  writetouchsidebarside(current === 'left' ? 'right' : 'left')
}
