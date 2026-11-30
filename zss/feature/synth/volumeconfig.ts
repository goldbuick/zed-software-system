import {
  storagereadconfigstring,
  storagewriteconfigstring,
} from 'zss/feature/storage'
import {
  WASM_DEFAULT_BGPLAY_VOLUME,
  WASM_DEFAULT_MAIN_VOLUME,
  WASM_DEFAULT_PLAY_VOLUME,
  WASM_DEFAULT_TTS_VOLUME,
} from 'zss/feature/synth/backend/wasm/wasmmainsab'
import type { SynthBackend } from 'zss/feature/synth/frontend/synthbackend'
import { isnumber } from 'zss/mapping/types'

export type VOLUME_CONFIG_KEY = 'vol' | 'playvol' | 'bgvol' | 'ttsvol'

const VOLUME_CONFIG_KEYS: VOLUME_CONFIG_KEY[] = [
  'vol',
  'playvol',
  'bgvol',
  'ttsvol',
]

const VOLUME_DEFAULTS: Record<VOLUME_CONFIG_KEY, number> = {
  vol: WASM_DEFAULT_MAIN_VOLUME,
  playvol: WASM_DEFAULT_PLAY_VOLUME,
  bgvol: WASM_DEFAULT_BGPLAY_VOLUME,
  ttsvol: WASM_DEFAULT_TTS_VOLUME,
}

/** Bump when shipping new linear/#vol-master defaults (volume keys only). */
export const VOLUME_CONFIG_REV = 2
const VOLUME_CONFIG_REV_KEY = 'volumeconfig_rev'

/** `#mediavol` default aligned with stem trims (see mediaqueue constants). */
export const VOLUME_DEFAULT_MEDIAVOL = 90

function parsevolumevalue(raw: string | undefined): number | undefined {
  if (raw === undefined || raw.trim() === '') {
    return undefined
  }
  const volume = Number(raw)
  if (!isnumber(volume) || Number.isNaN(volume)) {
    return undefined
  }
  return volume
}

/**
 * One-time rewrite of vol / playvol / bgvol / ttsvol / mediavol to current
 * defaults when `volumeconfig_rev` is missing or older than VOLUME_CONFIG_REV.
 * Does not touch FX prefs.
 */
export async function resetvolumekeysoncerev() {
  const raw = await storagereadconfigstring(VOLUME_CONFIG_REV_KEY)
  const rev = parsevolumevalue(raw)
  if (rev !== undefined && rev >= VOLUME_CONFIG_REV) {
    return
  }
  await storagewriteconfigstring('vol', String(WASM_DEFAULT_MAIN_VOLUME))
  await storagewriteconfigstring('playvol', String(WASM_DEFAULT_PLAY_VOLUME))
  await storagewriteconfigstring('bgvol', String(WASM_DEFAULT_BGPLAY_VOLUME))
  await storagewriteconfigstring('ttsvol', String(WASM_DEFAULT_TTS_VOLUME))
  await storagewriteconfigstring('mediavol', String(VOLUME_DEFAULT_MEDIAVOL))
  await storagewriteconfigstring(
    VOLUME_CONFIG_REV_KEY,
    String(VOLUME_CONFIG_REV),
  )
}

/** Old `vol` was play trim; move to `playvol` and reset `vol` to main default. */
export async function migratevolumekeysifneeded() {
  await resetvolumekeysoncerev()
  const playraw = await storagereadconfigstring('playvol')
  if (parsevolumevalue(playraw) !== undefined) {
    return
  }
  const oldvol = parsevolumevalue(await storagereadconfigstring('vol'))
  if (oldvol === undefined) {
    return
  }
  await storagewriteconfigstring('playvol', String(oldvol))
  await storagewriteconfigstring('vol', String(WASM_DEFAULT_MAIN_VOLUME))
}

export function storevolumeconfig(key: VOLUME_CONFIG_KEY, volume: number) {
  void storagewriteconfigstring(key, String(volume))
}

export async function readmainvolumeconfig(): Promise<number> {
  await migratevolumekeysifneeded()
  const raw = await storagereadconfigstring('vol')
  return parsevolumevalue(raw) ?? WASM_DEFAULT_MAIN_VOLUME
}

export async function readplayvolumeconfig(): Promise<number> {
  await migratevolumekeysifneeded()
  const raw = await storagereadconfigstring('playvol')
  return parsevolumevalue(raw) ?? WASM_DEFAULT_PLAY_VOLUME
}

export async function restorevolumesfromstorage(backend: SynthBackend) {
  await migratevolumekeysifneeded()
  for (const key of VOLUME_CONFIG_KEYS) {
    const raw = await storagereadconfigstring(key)
    const volume = parsevolumevalue(raw) ?? VOLUME_DEFAULTS[key]
    switch (key) {
      case 'vol':
        backend.setmainvolume(volume)
        break
      case 'playvol':
        backend.setplayvolume(volume)
        break
      case 'bgvol':
        backend.setbgplayvolume(volume)
        break
      case 'ttsvol':
        backend.setttsvolume(volume)
        break
    }
  }
}
