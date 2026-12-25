import { apierror } from 'zss/device/api'
import type { DEVICELIKE } from 'zss/device/types'
export function doasync(
  device: DEVICELIKE,
  player: string,
  asyncfunc: () => Promise<void> | void,
) {
  try {
    Promise.resolve(asyncfunc()).catch((error) => {
      console.error(error)
      apierror(device, player, 'crash', error?.message)
    })
  } catch (error: unknown) {
    console.error(error)
    const message = error instanceof Error ? error.message : String(error)
    apierror(device, player, 'crash', message)
  }
}
