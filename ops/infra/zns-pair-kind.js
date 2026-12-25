/**
 * ZNS pair kinds: peer join id and bytes hash only.
 * Shared by net-zns-worker and Jest.
 */

export const ZNS_PEER_KEY = 'peer'

/** bytes short keys: 4 letter + base36 time slice (see net-bytes-worker.js) */
export const BYTES_HASH_RE = /^[A-Za-z0-9]{8,96}$/

/** PeerJS ids: permissive safe string */
export const PEER_ID_RE = /^[a-zA-Z0-9_-]{4,256}$/

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function validatepeerid(value) {
  return typeof value === 'string' && PEER_ID_RE.test(value)
}

/**
 * @param {unknown} raw
 * @returns {string | null}
 */
export function normalizebytesvalue(raw) {
  const s = String(raw ?? '').trim()
  if (!s) {
    return null
  }
  if (/^https:\/\/bytes\.zed\.cafe\//i.test(s)) {
    try {
      const u = new URL(s)
      const seg = u.pathname.replace(/^\//, '').split('/')[0]
      if (BYTES_HASH_RE.test(seg)) {
        return seg
      }
    } catch {
      return null
    }
  }
  if (BYTES_HASH_RE.test(s)) {
    return s
  }
  return null
}

/**
 * Valid stored kinds only. Leftover text is not a kind.
 * @param {string} pathkey
 * @param {unknown} stored
 * @returns {'peer' | 'bytes' | undefined}
 */
export function resolvepairkind(pathkey, stored) {
  const value = String(stored ?? '')
  if (pathkey === ZNS_PEER_KEY) {
    return validatepeerid(value.trim()) ? 'peer' : undefined
  }
  if (BYTES_HASH_RE.test(value)) {
    return 'bytes'
  }
  return undefined
}

/**
 * @param {string} pathkey
 * @param {unknown} rawvalue
 * @returns {{ kind: 'peer', value: string } | { kind: 'bytes', value: string } | undefined}
 */
export function znssetvaluekind(pathkey, rawvalue) {
  if (pathkey === ZNS_PEER_KEY) {
    const peerid = String(rawvalue ?? '').trim()
    if (!validatepeerid(peerid)) {
      return undefined
    }
    return { kind: 'peer', value: peerid }
  }
  const hash = normalizebytesvalue(rawvalue)
  if (!hash) {
    return undefined
  }
  return { kind: 'bytes', value: hash }
}
