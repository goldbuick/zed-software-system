import { SOFTWARE } from 'zss/device/session'
import { readbroadcastactive } from 'zss/feature/broadcast/broadcastactive'
import {
  broadcastconfighasmediapipedest,
  broadcastconfighastransport,
  broadcastconfigreaddualformat,
  broadcastconfigreadenhanced,
  broadcastconfigtablerows,
} from 'zss/feature/broadcast/broadcastconfig'
import {
  mediapipeisbound,
  mediapipereadstreaming,
} from 'zss/feature/mediapipe/session'
import { terminalwritelines } from 'zss/feature/terminalwritelines'
import {
  zssheaderlines,
  zsstexttablelines,
  zsstexttape,
  zsszedlinkline,
} from 'zss/feature/zsstextui'

/** Terminal #broadcast menu (status table + actions). Host MAIN only. */
export function showbroadcastmenu(player: string) {
  const intablive = readbroadcastactive()
  const mediapipelive = mediapipereadstreaming()
  const live = intablive || mediapipelive
  const mediabound = mediapipeisbound()
  const rows: string[] = [...zssheaderlines('BROADCAST')]
  const hastransport = broadcastconfighastransport()

  if (mediabound || hastransport) {
    rows.push(
      ...zsstexttablelines(
        broadcastconfigtablerows({
          mediapipelive,
          intablive,
        }),
      ),
    )
    if (!intablive && mediabound) {
      const hasenhanced = broadcastconfigreadenhanced()
      const hasdualformat = broadcastconfigreaddualformat()
      const nextenhanced = hasenhanced ? 'off' : 'on'
      const nextdual = hasdualformat ? 'off' : 'on'
      if (hasenhanced && hasdualformat) {
        rows.push('$YELLOW dualformat+enhanced unsupported -- turn one off')
      } else if (hasenhanced) {
        rows.push('$GRAY twitch enhanced: landscape H only')
      }
      if (hasdualformat) {
        rows.push(
          'use $green#broadcast crop <ratio> to position vertical slice',
        )
      }
      if (!mediapipelive) {
        rows.push(
          'use $green#broadcast bitrate <kbps> / $green#broadcast fps <n>',
        )
      }
      if (hasenhanced) {
        rows.push(
          '$purpleboard TV on live; omitted from VOD (enhanced dual audio)',
        )
      } else {
        rows.push(
          '$GRAY single-track live includes board TV (VOD exclusion needs enhanced)',
        )
      }
      rows.push(
        zsszedlinkline(
          `broadcast enhanced ${nextenhanced}`,
          `Turn enhanced $${nextenhanced === 'on' ? 'green' : 'red'}${nextenhanced}`,
        ),
      )
      rows.push(
        zsszedlinkline(
          `broadcast dualformat ${nextdual}`,
          `Turn dual format $${nextdual === 'on' ? 'green' : 'red'}${nextdual}`,
        ),
      )
    }
  } else {
    rows.push('to use #broadcast, use the following commands')
    rows.push('$green#broadcast whip <endpoint|twitch|...> <bearer>')
    rows.push('$green#broadcast ivs-ll <stream-key>')
    rows.push('$green#broadcast ivs-rt <participant-token>')
    rows.push('these services need a $green#media connection')
    rows.push('$green#broadcast twitch <streamkey>')
    rows.push('$green#broadcast youtube <rtmp-url> <streamkey>')
    rows.push('$green#broadcast tiktok <rtmp-url> <streamkey>')
    rows.push('$green#broadcast custom <rtmp-url> <streamkey>')
  }

  if (live) {
    rows.push(zsszedlinkline('broadcast stop', '$redStop broadcast'))
  } else if (broadcastconfighasmediapipedest()) {
    rows.push(zsszedlinkline('broadcast start', '$greenStart broadcast'))
  }

  terminalwritelines(SOFTWARE, player, zsstexttape(...rows))
}
