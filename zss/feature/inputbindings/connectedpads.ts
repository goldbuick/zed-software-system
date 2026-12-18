/** Live map of pad index → Gamepad.id for remapping lookups. */

const indextoid = new Map<number, string>()
const idtoindex = new Map<string, number>()

export function setconnectedpad(index: number, id: string): void {
  const prev = indextoid.get(index)
  if (prev) {
    idtoindex.delete(prev)
  }
  indextoid.set(index, id)
  idtoindex.set(id, index)
}

export function clearconnectedpad(index: number): void {
  const id = indextoid.get(index)
  if (id) {
    idtoindex.delete(id)
  }
  indextoid.delete(index)
}

export function readpadidforindex(index: number): string | undefined {
  return indextoid.get(index)
}

export function readindexforpadid(id: string): number | undefined {
  return idtoindex.get(id)
}

export function listconnectedpads(): { index: number; id: string }[] {
  const out: { index: number; id: string }[] = []
  for (const [index, id] of indextoid) {
    out.push({ index, id })
  }
  out.sort((a, b) => a.index - b.index)
  return out
}

export function truncategamepadid(id: string, max = 28): string {
  if (id.length <= max) {
    return id
  }
  return `${id.slice(0, max - 3)}...`
}
