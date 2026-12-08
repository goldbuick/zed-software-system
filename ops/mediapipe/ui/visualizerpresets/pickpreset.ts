/** Pure preset pool pick helpers (no DOM). */

export type MQ_PRESET_ID = {
  id: string
}

/** Prefer a different preset id than current (for #media viz). */
export function pickotherrandompreset<T extends MQ_PRESET_ID>(
  pool: T[],
  currentid: string,
): T {
  if (!pool.length) {
    throw new Error('visualizer preset pool empty')
  }
  if (pool.length === 1) {
    return pool[0]
  }
  for (let attempt = 0; attempt < 12; ++attempt) {
    const next = pool[Math.floor(Math.random() * pool.length)]
    if (next.id !== currentid) {
      return next
    }
  }
  return pool[Math.floor(Math.random() * pool.length)]
}
