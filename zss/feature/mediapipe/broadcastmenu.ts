import { SOFTWARE } from 'zss/device/session'
import { readbroadcastactive } from 'zss/feature/broadcast/broadcastactive'
import {
  broadcastconfighasmediapipedest,
  broadcastconfighastransport,
  broadcastconfigreaddualformat,
  broadcastconfigreadenhanced,
  broadcastconfigtablerows,
} from 'zss/feature/broadcast/broadcastconfig'
import { mediapipereadstreaming } from 'zss/feature/mediapipe/session'
import { terminalwritelines } from 'zss/feature/terminalwritelines'
import {
  zssheaderlines,
  zsstextline,
  zsstexttablelines,
  zsstexttape,
  zsszedlinkline,
} from 'zss/feature/zsstextui'

/** Terminal #broadcast menu (status table + actions). Host MAIN only. */
export function showbroadcastmenu(player: string) {
  const intablive = readbroadcastactive()
  const mediapipelive = mediapipereadstreaming()
  const live = intablive || mediapipelive
  const rows: string[] = [...zssheaderlines('BROADCAST')]
  const hastransport = broadcastconfighastransport()
  if (hastransport) {
    rows.push(
      ...zsstexttablelines(
        broadcastconfigtablerows({
          mediapipelive,
          intablive,
        }),
      ),
    )
  }

  rows.push(
    zsstextline(
      '$GRAYset dest: #broadcast twitch|youtube|tiktok|custom|whip|ivs-ll|ivs-rt ...',
    ),
  )

  if (hastransport && !intablive) {
    const nextenhanced = broadcastconfigreadenhanced() ? 'off' : 'on'
    const nextdual = broadcastconfigreaddualformat() ? 'off' : 'on'
    rows.push(
      zsszedlinkline(
        `broadcast enhanced ${nextenhanced}`,
        `Enhanced $green${nextenhanced}`,
      ),
    )
    rows.push(
      zsszedlinkline(
        `broadcast dualformat ${nextdual}`,
        `Dual format $green${nextdual}`,
      ),
    )
  }

  if (live) {
    rows.push(zsszedlinkline('broadcast stop', '$redStop broadcast'))
  } else if (broadcastconfighasmediapipedest()) {
    rows.push(zsszedlinkline('broadcast start', '$greenStart broadcast'))
  }

  terminalwritelines(SOFTWARE, player, zsstexttape(...rows))
}
