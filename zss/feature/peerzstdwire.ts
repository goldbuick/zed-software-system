import { compress, decompress } from '@bokuweb/zstd-wasm'
import { pack, unpack } from 'msgpackr'
import type { MESSAGE } from 'zss/device/types'
/** Interactive peer wire; books use 15 in memorycompressbooks. */
const PEER_WIRE_ZSTD_LEVEL = 3

/** Magic + flags framing so tiny messages skip zstd (prod emit+zstd tax). */
const PEER_WIRE_MAGIC = 0x5a // 'Z'
const PEER_WIRE_FLAG_RAW = 0x00
const PEER_WIRE_FLAG_ZSTD = 0x01
/** Packed payloads below this stay uncompressed. */
const PEER_WIRE_ZSTD_MIN_BYTES = 128

/** Requires prior `await ensurezstdwasm()` (e.g. DataConnection open). */
export function encodepeerwire(message: MESSAGE): Uint8Array {
  const packed = pack(message)
  const body =
    packed instanceof Uint8Array
      ? packed
      : new Uint8Array(packed as ArrayBuffer)
  if (body.byteLength < PEER_WIRE_ZSTD_MIN_BYTES) {
    const out = new Uint8Array(2 + body.byteLength)
    out[0] = PEER_WIRE_MAGIC
    out[1] = PEER_WIRE_FLAG_RAW
    out.set(body, 2)
    return out
  }
  const compressed = compress(body, PEER_WIRE_ZSTD_LEVEL)
  const zstd =
    compressed instanceof Uint8Array
      ? compressed
      : new Uint8Array(compressed as ArrayBuffer)
  const out = new Uint8Array(2 + zstd.byteLength)
  out[0] = PEER_WIRE_MAGIC
  out[1] = PEER_WIRE_FLAG_ZSTD
  out.set(zstd, 2)
  return out
}

/** Requires prior `await ensurezstdwasm()`. */
export function decodepeerwire(bytes: Uint8Array): MESSAGE {
  if (bytes.length >= 2 && bytes[0] === PEER_WIRE_MAGIC) {
    const flag = bytes[1]
    const body = bytes.subarray(2)
    if (flag === PEER_WIRE_FLAG_RAW) {
      return unpack(body)
    }
    if (flag === PEER_WIRE_FLAG_ZSTD) {
      return unpack(decompress(body))
    }
  }
  // Legacy: entire buffer is zstd(msgpack(message)).
  return unpack(decompress(bytes))
}

export async function netmsgtounit8(
  data: unknown,
): Promise<Uint8Array | undefined> {
  if (data instanceof Uint8Array) {
    return data
  }
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data)
  }
  if (ArrayBuffer.isView(data)) {
    const v = data
    return new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
  }
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    return new Uint8Array(await data.arrayBuffer())
  }
  return undefined
}
