import {
  gadgetclientbonk,
  gadgetclientfadein,
  gadgetclientfadeout,
  gadgetclientflash,
  gadgetclientirisin,
  gadgetclientirisout,
  gadgetclientrumble,
  gadgetclientshake,
  gadgetclientwipein,
  gadgetclientwipeout,
  gadgetclientzap,
} from 'zss/device/api'
import { SOFTWARE } from 'zss/device/session'
import {
  hasbonk,
  hasfadein,
  hasfadeout,
  hasflash,
  hasirisin,
  hasirisout,
  hasrumble,
  hasshake,
  haswipein,
  haswipeout,
  haszap,
  stripbonk,
  stripfadein,
  stripfadeout,
  stripflash,
  stripirisin,
  stripirisout,
  striprumble,
  stripshake,
  stripwipein,
  stripwipeout,
  stripzap,
} from 'zss/words/textformat'

/** Fire gadget screen FX from text directives and return the stripped line. */
export function applytextscreenfx(text: string, player: string): string {
  if (hasbonk(text)) {
    gadgetclientbonk(SOFTWARE, player)
    text = stripbonk(text)
  }
  if (haszap(text)) {
    gadgetclientzap(SOFTWARE, player)
    text = stripzap(text)
  }
  if (hasshake(text)) {
    gadgetclientshake(SOFTWARE, player)
    text = stripshake(text)
  }
  if (hasflash(text)) {
    gadgetclientflash(SOFTWARE, player)
    text = stripflash(text)
  }
  if (hasrumble(text)) {
    gadgetclientrumble(SOFTWARE, player)
    text = striprumble(text)
  }
  if (hasfadeout(text)) {
    gadgetclientfadeout(SOFTWARE, player)
    text = stripfadeout(text)
  }
  if (haswipeout(text)) {
    gadgetclientwipeout(SOFTWARE, player)
    text = stripwipeout(text)
  }
  if (hasirisout(text)) {
    gadgetclientirisout(SOFTWARE, player)
    text = stripirisout(text)
  }
  if (hasfadein(text)) {
    gadgetclientfadein(SOFTWARE, player)
    text = stripfadein(text)
  }
  if (haswipein(text)) {
    gadgetclientwipein(SOFTWARE, player)
    text = stripwipein(text)
  }
  if (hasirisin(text)) {
    gadgetclientirisin(SOFTWARE, player)
    text = stripirisin(text)
  }
  return text
}
