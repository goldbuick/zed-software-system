import { useSyncExternalStore } from 'react'
import {
  readbroadcastsecretsrevision,
  subscribebroadcastsecrets,
} from 'zss/feature/broadcast/broadcastsecrets'

/** Re-render CLI / panel paint when live secret masking changes. */
export function useBroadcastSecretsPaint(): void {
  useSyncExternalStore(
    subscribebroadcastsecrets,
    readbroadcastsecretsrevision,
    readbroadcastsecretsrevision,
  )
}
