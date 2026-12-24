/** Session-only broadcast/chat/media credentials. Display mask is live-gated. */

import { useSyncExternalStore } from 'react'
import {
  readbroadcastactive,
  subscribebroadcastactive,
} from 'zss/feature/broadcast/broadcastactive'
import { mediapipereadboundpeerid } from 'zss/feature/mediapipe/session'

const MEDIAPIPE_ID_RE = /mp_[A-Za-z0-9-]+/g

const CHAT_SECRET_KEYS = new Set([
  'twitchtoken',
  'mastodontoken',
  'token',
  'md_token',
  'apppassword',
  'blueskyapppassword',
  'bsky_app_pass',
])

const secrets = new Set<string>()
const listeners = new Set<() => void>()
let mediapipecaptureactive = false
let revision = 0

function notifybroadcastsecrets(): void {
  revision += 1
  for (const listener of listeners) {
    listener()
  }
}

export function subscribebroadcastsecrets(listener: () => void): () => void {
  listeners.add(listener)
  const unsubactive = subscribebroadcastactive(listener)
  return () => {
    listeners.delete(listener)
    unsubactive()
  }
}

export function readbroadcastsecretsrevision(): number {
  return revision
}

export function useBroadcastSecretsPaint(): void {
  useSyncExternalStore(
    subscribebroadcastsecrets,
    readbroadcastsecretsrevision,
    readbroadcastsecretsrevision,
  )
}

export function setmediapipecaptureactive(active: boolean): void {
  if (mediapipecaptureactive === active) {
    return
  }
  mediapipecaptureactive = active
  notifybroadcastsecrets()
}

export function readmediapipecaptureactive(): boolean {
  return mediapipecaptureactive
}

export function readbroadcastsecretslive(): boolean {
  return readbroadcastactive() || mediapipecaptureactive
}

export function rememberbroadcastsecret(value: string | undefined): void {
  const secret = String(value ?? '').trim()
  if (!secret) {
    return
  }
  if (secrets.has(secret)) {
    return
  }
  secrets.add(secret)
  notifybroadcastsecrets()
}

export function clearbroadcastsecrets(): void {
  secrets.clear()
  notifybroadcastsecrets()
}

export function readbroadcastsecrets(): string[] {
  return [...secrets]
}

function stars(length: number): string {
  return '*'.repeat(Math.max(0, length))
}

function splitcliwords(line: string): string[] {
  return line
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0)
}

function commandname(word: string): string {
  const trimmed = word.trim()
  const bare = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed
  return bare.toLowerCase()
}

function rememberkvsecrets(words: string[]): string[] {
  const found: string[] = []
  for (const word of words) {
    const eq = word.indexOf('=')
    if (eq <= 0) {
      continue
    }
    const key = word.slice(0, eq).trim().toLowerCase()
    const val = word.slice(eq + 1)
    if (CHAT_SECRET_KEYS.has(key) && val) {
      found.push(val)
    }
  }
  return found
}

function positionalchatsecrets(kind: string, rest: string[]): string[] {
  const positional: string[] = []
  for (const word of rest) {
    if (word.includes('=')) {
      continue
    }
    positional.push(word)
  }
  const found: string[] = []
  if (kind === 'mastodon' && positional[3]) {
    found.push(positional[3])
  }
  if (kind === 'bluesky' && positional[3]) {
    found.push(positional[3])
  }
  return found
}

/** Credential strings present on a CLI line (does not require live). */
export function secretstringsfromcliline(line: string): string[] {
  const words = splitcliwords(line)
  if (words.length === 0) {
    return []
  }
  const cmd = commandname(words[0] ?? '')
  const found: string[] = []
  if (cmd === 'broadcast') {
    const head = commandname(words[1] ?? '')
    if (head === 'twitch' && words[2]) {
      found.push(words[2])
    } else if (
      (head === 'youtube' || head === 'tiktok' || head === 'custom') &&
      words[3]
    ) {
      found.push(words[3])
    } else if (head === 'whip' && words[3]) {
      found.push(words[3])
    } else if ((head === 'ivs-ll' || head === 'ivs-rt') && words[2]) {
      found.push(words[2])
    }
  } else if (cmd === 'chat') {
    found.push(...rememberkvsecrets(words.slice(1)))
    const head = commandname(words[1] ?? '')
    if (head === 'start') {
      const kind = commandname(words[2] ?? '')
      found.push(...positionalchatsecrets(kind, words.slice(3)))
    } else if (head === 'profile') {
      const sub = commandname(words[2] ?? '')
      if (sub === 'save') {
        const kind = commandname(words[4] ?? '')
        found.push(...positionalchatsecrets(kind, words.slice(5)))
      } else if (sub === 'show') {
        found.push(...rememberkvsecrets(words.slice(3)))
      }
    } else if (head && head !== 'stop' && head !== 'say') {
      found.push(...positionalchatsecrets('twitch', words.slice(1)))
    }
  } else if (cmd === 'media') {
    const peer = words[1] ?? ''
    if (peer.toLowerCase().startsWith('mp_')) {
      found.push(peer)
    }
  }
  return found.filter((value) => value.length > 0)
}

export function rememberbroadcastsecretsfromcli(line: string): void {
  for (const secret of secretstringsfromcliline(line)) {
    rememberbroadcastsecret(secret)
  }
}

export function rememberchatstartsecrets(payload: {
  twitchtoken?: string
  mastodontoken?: string
  blueskyapppassword?: string
}): void {
  rememberbroadcastsecret(payload.twitchtoken)
  rememberbroadcastsecret(payload.mastodontoken)
  rememberbroadcastsecret(payload.blueskyapppassword)
}

export function rememberbroadcaststartsecrets(payload: {
  kind?: string
  bearer?: string
  streamKey?: string
  token?: string
}): void {
  rememberbroadcastsecret(payload.bearer)
  rememberbroadcastsecret(payload.streamKey)
  rememberbroadcastsecret(payload.token)
}

function collectpaintscrets(text: string): string[] {
  const found = new Set<string>()
  for (const secret of secrets) {
    found.add(secret)
  }
  for (const secret of secretstringsfromcliline(text)) {
    found.add(secret)
  }
  const bound = mediapipereadboundpeerid()
  if (bound) {
    found.add(bound)
  }
  const ids = text.match(MEDIAPIPE_ID_RE)
  if (ids) {
    for (const id of ids) {
      found.add(id)
    }
  }
  return [...found].sort((a, b) => b.length - a.length)
}

/** Same-length `*` mask. Identity when broadcast capture is idle. */
export function maskbroadcastsecrets(text: string): string {
  if (!text || !readbroadcastsecretslive()) {
    return text
  }
  let out = text
  for (const secret of collectpaintscrets(text)) {
    if (!secret || !out.includes(secret)) {
      continue
    }
    out = out.split(secret).join(stars(secret.length))
  }
  return out
}
