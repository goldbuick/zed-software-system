import { SOFTWARE } from 'zss/device/session'
import { readbroadcastactive } from 'zss/feature/broadcast/broadcastactive'
import { terminalwritelines } from 'zss/feature/terminalwritelines'
import {
  zssheaderlines,
  zsssectionlines,
  zsstextline,
  zsstexttape,
  zsszedlinkline,
} from 'zss/feature/zsstextui'

export function showbroadcastmenu(player: string) {
  const rows: string[] = [
    ...zssheaderlines('BROADCAST'),
    // zsstextline('canvas video + synth audio from this session'),
    // ...zsssectionlines('Mediapipe companion'),
    // zsstextline('$GRAY1. #media <mp_peerid> (from mediapipe app clipboard)'),
    // zsstextline('$GRAY2. #broadcast twitch <key> | custom <url> <key>'),
    // zsstextline(
    //   '$GRAY3. #broadcast enhanced on|off  dualformat on|off  crop 0.5',
    // ),
    // zsstextline('$GRAY4. #broadcast start | stop | status'),
    // zsstextline(
    //   '$GRAYtwitch enhanced: H only; dualformat+enhanced unsupported; board-TV on live bus only',
    // ),
    // ...zsssectionlines('Twitch WHIP (in-tab)'),
    // '!runit #broadcast whip ;$purpleTwitch $greenWHIP -- no mediapipe needed',
    // ...zsssectionlines('Amazon IVS'),
    // '!runit #broadcast ivs-ll ;$purpleIVS $greenlow-latency -- stream key',
    // '!runit #broadcast ivs-rt ;$purpleIVS $greenReal-Time -- participant token',
    // ...zsssectionlines('WHIP / LiveKit Ingress'),
    // '!runit #broadcast whip ;$greenCustom WHIP -- paste URL then bearer',
    // zsstextline('$GRAYLiveKit: use WHIP URL from CreateIngress + bearer'),
  ]
  if (readbroadcastactive()) {
    rows.push(...zsssectionlines('Control'))
    rows.push(zsszedlinkline('broadcast stop', '$redStop broadcast'))
  }
  rows.push(zsszedlinkline('bridge status', '$grayCheck status'))
  terminalwritelines(SOFTWARE, player, zsstexttape(...rows))
}
