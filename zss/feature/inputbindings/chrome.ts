import { registerterminalopen, registerterminalquickopen } from 'zss/device/api'
import { SOFTWARE } from 'zss/device/session'
import type { CHROME_ACTION_ID } from 'zss/feature/inputbindings/schema'

export function dispatchchromeaction(
  action: CHROME_ACTION_ID,
  player: string,
): void {
  switch (action) {
    case 'quickcli':
      registerterminalquickopen(SOFTWARE, player, '')
      break
    case 'tapeopen':
      registerterminalopen(SOFTWARE, player)
      break
    case 'openhash':
      registerterminalopen(SOFTWARE, player, '#')
      break
  }
}
