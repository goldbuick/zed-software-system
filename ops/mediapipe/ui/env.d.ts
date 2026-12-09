/// <reference types="vite/client" />

import type {
  MP_AUDIO_BRIDGE,
  MP_FRAME_BRIDGE,
  MQ_BRIDGE,
  MQ_DEV_BRIDGE,
} from '../src/shared/ipc'

declare global {
  interface Window {
    mq?: MQ_BRIDGE
    mqdev?: MQ_DEV_BRIDGE
    mpframe?: MP_FRAME_BRIDGE
    mpaudio?: MP_AUDIO_BRIDGE
  }
}

export {}
