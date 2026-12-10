import { doasync } from 'zss/device/doasync'
import { SOFTWARE } from 'zss/device/session'
import { bridgereadallprofiles } from 'zss/feature/bridgeprofiles'
import { buildchatmenulines } from 'zss/feature/chat/chatmenulines'
import { readchatslotstatus } from 'zss/feature/chat/chatslots'
import { terminalwritelines } from 'zss/feature/terminalwritelines'
import { zsstexttape } from 'zss/feature/zsstextui'

/** One tape write after saved profiles load. Slot state is read sync. */
export function showchatmenu(player: string) {
  doasync(SOFTWARE, player, async () => {
    const profiles = await bridgereadallprofiles()
    const slots = readchatslotstatus()
    terminalwritelines(
      SOFTWARE,
      player,
      zsstexttape(...buildchatmenulines(slots, profiles)),
    )
  })
}
