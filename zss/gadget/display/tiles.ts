import {
  DataTexture,
  DoubleSide,
  RGBAIntegerFormat,
  ShaderMaterial,
  Uniform,
  UnsignedByteType,
  Vector2,
} from 'three'
import { PERF_TILE_SUBIMAGE, RUNTIME } from 'zss/config'
import { loadcharsetfrombytes, loadpalettefrombytes } from 'zss/feature/bytes'
import { CHARSET } from 'zss/feature/charset'
import { PALETTE } from 'zss/feature/palette'
import { convertpalettetocolors } from 'zss/gadget/data/palette'
import { palettetothreecolors } from 'zss/gadget/data/palettethree'
import { CHARS_PER_ROW } from 'zss/gadget/data/types'
import { noiseutilshader } from 'zss/gadget/fx/util'
import { MAYBE } from 'zss/mapping/types'
import { recordtiletextureupload } from 'zss/perf/renderupdatestats'
import { COLOR } from 'zss/words/types'

import { cloneMaterial, interval, time } from './anim'
import { BAYER_DITHER_GLSL } from './dither'
import { celltorendervalue } from './cellvalue'
import { createbitmaptexture } from './textures'

type TILE_CHAR = MAYBE<string | number>
type TILE_CHARS = TILE_CHAR[]
type TILE_COLORS = MAYBE<number>[]

const QUAD_BOTTOM_LEFT = [0, 1, 0]
const QUAD_BOTTOM_RIGHT = [1, 1, 0]
const QUAD_TOP_RIGHT = [1, 0, 0]
const QUAD_TOP_LEFT = [0, 0, 0]

const QUAD_POSITIONS = new Float32Array([
  ...QUAD_BOTTOM_LEFT,
  ...QUAD_TOP_RIGHT,
  ...QUAD_BOTTOM_RIGHT,
  ...QUAD_BOTTOM_LEFT,
  ...QUAD_TOP_LEFT,
  ...QUAD_TOP_RIGHT,
])

const QUAD_UVS = new Float32Array([
  ...QUAD_BOTTOM_LEFT.slice(0, 2),
  ...QUAD_TOP_RIGHT.slice(0, 2),
  ...QUAD_BOTTOM_RIGHT.slice(0, 2),

  ...QUAD_BOTTOM_LEFT.slice(0, 2),
  ...QUAD_TOP_LEFT.slice(0, 2),
  ...QUAD_TOP_RIGHT.slice(0, 2),
])

export function updateTilemapDataTexture(
  texture: DataTexture,
  width: number,
  height: number,
  tchar: TILE_CHARS,
  tcolor: TILE_COLORS,
  tbg: TILE_COLORS,
  dirtycells?: Iterable<number>,
) {
  const size = width * height * 4
  const data = texture.image.data
  const cells = width * height
  const UNICODE_SENTINEL = 255

  if (PERF_TILE_SUBIMAGE && dirtycells) {
    // partial CPU fill: only write the dirty cells.
    let touched = 0
    let mint = cells
    let maxt = -1
    for (const t of dirtycells) {
      if (t < 0 || t >= cells) {
        continue
      }
      const num = celltorendervalue(tchar[t] ?? 0)
      const isunicode = num > 255
      const i = t * 4
      data[i] = isunicode ? 0 : num % CHARS_PER_ROW
      data[i + 1] = isunicode ? 0 : Math.floor(num / CHARS_PER_ROW)
      data[i + 2] = isunicode ? UNICODE_SENTINEL : (tcolor[t] ?? 16)
      data[i + 3] = tbg[t] ?? 16
      touched += 1
      if (t < mint) {
        mint = t
      }
      if (t > maxt) {
        maxt = t
      }
    }
    if (touched > 0 && maxt >= 0) {
      // hint three.js that only a contiguous range needs reupload; the
      // renderer can use texSubImage2D when supported.
      const startbyte = mint * 4
      const countbytes = (maxt - mint + 1) * 4
      try {
        ;(texture as any).addUpdateRange?.(startbyte, countbytes)
      } catch {
        // ignore - texture range API may be unavailable
      }
      texture.needsUpdate = true
      recordtiletextureupload(countbytes)
    }
    return texture
  }

  for (let i = 0, t = 0; i < size; ++t) {
    const num = celltorendervalue(tchar[t] ?? 0)
    const isunicode = num > 255
    // x, y, color, bg (sentinel color 255 = unicode cell, bg only)
    data[i++] = isunicode ? 0 : num % CHARS_PER_ROW
    data[i++] = isunicode ? 0 : Math.floor(num / CHARS_PER_ROW)
    data[i++] = isunicode ? UNICODE_SENTINEL : (tcolor[t] ?? 16)
    data[i++] = tbg[t] ?? 16
  }
  texture.needsUpdate = true
  recordtiletextureupload(size)
  return texture
}

export function createTilemapDataTexture(width: number, height: number) {
  const data = new Uint8Array(4 * width * height)
  const texture = new DataTexture(
    data,
    width,
    height,
    RGBAIntegerFormat,
    UnsignedByteType,
  )
  texture.internalFormat = 'RGBA8UI'
  return texture
}

export function createTilemapBufferGeometryAttributes(
  width: number,
  height: number,
) {
  const right = width * RUNTIME.DRAW_CHAR_WIDTH()
  const bottom = height * RUNTIME.DRAW_CHAR_HEIGHT()
  const positions = QUAD_POSITIONS.map((v, index) => {
    switch (index % 3) {
      case 0:
        return v * right
      case 1:
        return v * bottom
      default:
        return v
    }
  })

  return {
    position: positions,
    uv: QUAD_UVS,
  }
}

const CAP_BOTTOM_LEFT = [0, 1, 1]
const CAP_BOTTOM_RIGHT = [1, 1, 1]
const CAP_TOP_RIGHT = [1, 0, 1]
const CAP_TOP_LEFT = [0, 0, 1]

const CAP_POSITIONS = new Float32Array([
  // front
  ...QUAD_BOTTOM_LEFT,
  ...CAP_BOTTOM_RIGHT,
  ...QUAD_BOTTOM_RIGHT,
  ...QUAD_BOTTOM_LEFT,
  ...CAP_BOTTOM_LEFT,
  ...CAP_BOTTOM_RIGHT,
  // back
  ...QUAD_TOP_LEFT,
  ...CAP_TOP_RIGHT,
  ...QUAD_TOP_RIGHT,
  ...QUAD_TOP_LEFT,
  ...CAP_TOP_LEFT,
  ...CAP_TOP_RIGHT,
  // right
  ...QUAD_BOTTOM_RIGHT,
  ...CAP_TOP_RIGHT,
  ...QUAD_TOP_RIGHT,
  ...QUAD_BOTTOM_RIGHT,
  ...CAP_BOTTOM_RIGHT,
  ...CAP_TOP_RIGHT,
  // left
  ...QUAD_BOTTOM_LEFT,
  ...CAP_TOP_LEFT,
  ...QUAD_TOP_LEFT,
  ...QUAD_BOTTOM_LEFT,
  ...CAP_BOTTOM_LEFT,
  ...CAP_TOP_LEFT,
])

const CAP_UVS = new Float32Array([
  // front
  ...QUAD_BOTTOM_LEFT.slice(0, 2),
  ...QUAD_TOP_RIGHT.slice(0, 2),
  ...QUAD_BOTTOM_RIGHT.slice(0, 2),
  ...QUAD_BOTTOM_LEFT.slice(0, 2),
  ...QUAD_TOP_LEFT.slice(0, 2),
  ...QUAD_TOP_RIGHT.slice(0, 2),
  // back
  ...QUAD_BOTTOM_LEFT.slice(0, 2),
  ...QUAD_TOP_RIGHT.slice(0, 2),
  ...QUAD_BOTTOM_RIGHT.slice(0, 2),
  ...QUAD_BOTTOM_LEFT.slice(0, 2),
  ...QUAD_TOP_LEFT.slice(0, 2),
  ...QUAD_TOP_RIGHT.slice(0, 2),
  // right
  ...QUAD_BOTTOM_RIGHT.slice(0, 2),
  ...QUAD_TOP_LEFT.slice(0, 2),
  ...QUAD_BOTTOM_LEFT.slice(0, 2),
  ...QUAD_BOTTOM_RIGHT.slice(0, 2),
  ...QUAD_TOP_RIGHT.slice(0, 2),
  ...QUAD_TOP_LEFT.slice(0, 2),
  // left
  ...QUAD_BOTTOM_LEFT.slice(0, 2),
  ...QUAD_TOP_RIGHT.slice(0, 2),
  ...QUAD_BOTTOM_RIGHT.slice(0, 2),
  ...QUAD_BOTTOM_LEFT.slice(0, 2),
  ...QUAD_TOP_LEFT.slice(0, 2),
  ...QUAD_TOP_RIGHT.slice(0, 2),
])

export function createPillarBufferGeometryAttributes(
  width: number,
  height: number,
) {
  const drawwidth = width * RUNTIME.DRAW_CHAR_WIDTH()
  const drawheight = height * RUNTIME.DRAW_CHAR_HEIGHT()
  const positions = CAP_POSITIONS.map((v, index) => {
    switch (index % 3) {
      case 0: // x
        return v * drawwidth
      case 1: // y
        return v * drawheight
      default: // z
        return v * drawheight
    }
  })
  return {
    position: positions,
    uv: CAP_UVS,
  }
}

const BILL_BOTTOM_LEFT = [-0.5, 0, 0]
const BILL_BOTTOM_RIGHT = [0.5, 0, 0]
const BILL_TOP_RIGHT = [0.5, 0, 1]
const BILL_TOP_LEFT = [-0.5, 0, 1]

const BILL_POSITIONS = new Float32Array([
  ...BILL_BOTTOM_LEFT,
  ...BILL_TOP_RIGHT,
  ...BILL_BOTTOM_RIGHT,
  ...BILL_BOTTOM_LEFT,
  ...BILL_TOP_LEFT,
  ...BILL_TOP_RIGHT,
])

export function createBillboardBufferGeometryAttributes() {
  const drawwidth = RUNTIME.DRAW_CHAR_WIDTH()
  const drawheight = RUNTIME.DRAW_CHAR_HEIGHT()
  const positions = BILL_POSITIONS.map((v, index) => {
    switch (index % 3) {
      case 0: // x
        return v * drawwidth
      case 1: // y
        return v * drawheight
      default: // z
        return v * drawheight
    }
  })
  return {
    position: positions,
    uv: QUAD_UVS,
  }
}

const palette = palettetothreecolors(
  convertpalettetocolors(loadpalettefrombytes(PALETTE)),
)
const charset = createbitmaptexture(loadcharsetfrombytes(CHARSET))

const tilemapMaterial = new ShaderMaterial({
  // settings
  transparent: false,
  side: DoubleSide,
  uniforms: {
    time,
    interval,
    palette: new Uniform(palette),
    map: new Uniform(charset),
    data: new Uniform(null),
    size: new Uniform(new Vector2()),
    step: new Uniform(new Vector2()),
    flip: new Uniform(true),
    ditheralpha: new Uniform(1),
  },
  // vertex shader
  vertexShader: `
    precision highp float;
    varying vec2 vUv;
    void main() {
      vec4 mvPosition = vec4(position, 1.0);
      #ifdef USE_INSTANCING
      	mvPosition = instanceMatrix * mvPosition;
      #endif        
      mvPosition = modelViewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;
      vUv = uv;
    }
  `,
  // fragment shader
  fragmentShader: `
    precision highp float;
    uniform float time;
    uniform float interval;
    uniform sampler2D map;
    uniform usampler2D data;
    uniform vec3 palette[16];
    uniform vec2 size;
    uniform vec2 step;
    uniform bool flip;
    uniform float ditheralpha;
    varying vec2 vUv;

    ${noiseutilshader}
    ${BAYER_DITHER_GLSL}

    float exponentialInOut(float t) {
      return t == 0.0 || t == 1.0
        ? t
        : t < 0.5
          ? +0.5 * pow(2.0, (20.0 * t) - 10.0)
          : -0.5 * pow(2.0, 10.0 - (t * 20.0)) + 1.0;
    }

    float cyclefromtime() {
      float flux = snoise(vUv * 5.0) * 0.05;
      float cycle = mod(time * 2.5 + flux, interval * 2.0) / interval;
      return exponentialInOut(abs(cycle - 1.0));
    }

    void main() {
      discardbayer(ditheralpha);
      uvec4 tiledata = texture(data, vUv);
      int colori = int(tiledata.z);
      int bgi = int(tiledata.w);
      if (colori == 255) {
        if (bgi >= ${COLOR.ONCLEAR}) {
          discard;
        }
        int pi = clamp(bgi, 0, 15);
        gl_FragColor.rgb = palette[pi];
        gl_FragColor.a = 1.0;
        return;
      }

      vec2 charPosition = mod(vUv, size) / size;
      vec2 uv = vec2(charPosition.x * step.x, charPosition.y * step.y);
      
      vec3 color;
      if (colori > 31) {
        vec3 bg = palette[bgi];
        color = palette[colori - 33];
        color = mix(bg, color, cyclefromtime());
      } else {
        color = palette[colori % 16];
      }

      uv.x += step.x * float(tiledata.x);
      uv.y += step.y * float(tiledata.y);
      if (flip) {
        uv.y = 1.0 - uv.y;
      }

      vec3 blip = texture(map, uv).rgb;

      if (blip.r == 0.0) {
        if (bgi >= ${COLOR.ONCLEAR}) {
          discard;
        }
        color = palette[bgi];
      }

      gl_FragColor.rgb = color;
      gl_FragColor.a = 1.0;
    }
  `,
})

export function createTilemapMaterial() {
  return cloneMaterial(tilemapMaterial)
}
