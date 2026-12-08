/**
 * QR PNG for ZNS login emails — encodes the magic deeplink.
 * Pure JS (uqr + minimal PNG); safe for Workers and Node preview.
 */
import { encode } from 'uqr'

const PNG_SIG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

function u32be(n) {
  return new Uint8Array([
    (n >>> 24) & 0xff,
    (n >>> 16) & 0xff,
    (n >>> 8) & 0xff,
    n & 0xff,
  ])
}

function pngchunk(type, data) {
  const typebytes = new TextEncoder().encode(type)
  const len = u32be(data.length)
  const body = new Uint8Array(4 + data.length)
  body.set(typebytes, 0)
  body.set(data, 4)
  const crc = u32be(crc32(body))
  const out = new Uint8Array(4 + body.length + 4)
  out.set(len, 0)
  out.set(body, 4)
  out.set(crc, 4 + body.length)
  return out
}

function adler32(data) {
  let a = 1
  let b = 0
  for (let i = 0; i < data.length; i++) {
    a = (a + data[i]) % 65521
    b = (b + a) % 65521
  }
  return ((b << 16) | a) >>> 0
}

/** Store zlib (uncompressed deflate blocks) for small QR bitmaps. */
function zlibstore(raw) {
  const blocks = []
  let offset = 0
  while (offset < raw.length) {
    const chunk = Math.min(65535, raw.length - offset)
    const final = offset + chunk >= raw.length ? 1 : 0
    const header = new Uint8Array(5)
    header[0] = final
    header[1] = chunk & 0xff
    header[2] = (chunk >> 8) & 0xff
    header[3] = ~chunk & 0xff
    header[4] = (~chunk >> 8) & 0xff
    const slice = raw.subarray(offset, offset + chunk)
    const part = new Uint8Array(5 + slice.length)
    part.set(header, 0)
    part.set(slice, 5)
    blocks.push(part)
    offset += chunk
  }
  const cmf = 0x78
  const flg = 0x01
  const adler = u32be(adler32(raw))
  let total = 2 + 4
  for (let i = 0; i < blocks.length; i++) {
    total += blocks[i].length
  }
  const out = new Uint8Array(total)
  out[0] = cmf
  out[1] = flg
  let at = 2
  for (let i = 0; i < blocks.length; i++) {
    out.set(blocks[i], at)
    at += blocks[i].length
  }
  out.set(adler, at)
  return out
}

/**
 * @param {string} content deeplink URL
 * @param {{ modulesize?: number, border?: number }} [opts]
 * @returns {Uint8Array} PNG bytes
 */
export function buildznscodeemailqrpng(content, opts = {}) {
  const modulesize = Math.max(2, opts.modulesize ?? 4)
  const border = opts.border ?? 2
  const qr = encode(String(content ?? ''), { ecc: 'M', border })
  const size = qr.size
  const width = size * modulesize
  const height = width
  const rowbytes = 1 + width * 3
  const raw = new Uint8Array(rowbytes * height)
  for (let y = 0; y < height; y++) {
    const mody = Math.floor(y / modulesize)
    const rowstart = y * rowbytes
    raw[rowstart] = 0
    for (let x = 0; x < width; x++) {
      const modx = Math.floor(x / modulesize)
      const black = qr.data[mody]?.[modx] === true
      const px = rowstart + 1 + x * 3
      const v = black ? 0 : 255
      raw[px] = v
      raw[px + 1] = v
      raw[px + 2] = v
    }
  }
  const ihdr = new Uint8Array(13)
  ihdr.set(u32be(width), 0)
  ihdr.set(u32be(height), 4)
  ihdr[8] = 8
  ihdr[9] = 2
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0
  const idat = zlibstore(raw)
  const parts = [PNG_SIG, pngchunk('IHDR', ihdr), pngchunk('IDAT', idat), pngchunk('IEND', new Uint8Array(0))]
  let total = 0
  for (let i = 0; i < parts.length; i++) {
    total += parts[i].length
  }
  const out = new Uint8Array(total)
  let at = 0
  for (let i = 0; i < parts.length; i++) {
    out.set(parts[i], at)
    at += parts[i].length
  }
  return out
}

export const ZNS_EMAIL_QR_CID = 'zns-qr'
export const ZNS_EMAIL_QR_WIDTH = 168
