import butterchurn from 'butterchurn'
import butterchurnPresets from 'butterchurn-presets'

import { MQ_CANVAS_HEIGHT, MQ_CANVAS_WIDTH } from '../tvcanvas'

import { blitvizcontrast } from './contrastblit'
import type {
  MQ_VISUALIZER_PRESET,
  MQ_VISUALIZER_PRESET_HANDLE,
  MQ_VISUALIZER_PRESET_OPTS,
} from './types'

/**
 * Default butterchurn-presets pack. Every name below loads and renders.
 * Blacklist -- do not re-add:
 * 2026-08-21 b48f5e29:
 *   _Geiss - Artifact 01
 *   _Geiss - Desert Rose 2
 *   _Geiss - untitled
 *   _Rovastar + Geiss - Hurricane Nightmare (Posterize Mix)
 *   Aderrasi + Geiss - Airhandler (Kali Mix) - Canvas Mix
 *   Geiss - Cauldron - painterly 2 (saturation remix)
 *   Rovastar + Loadus + Geiss - FractalDrop (Triple Mix)
 * 2026-08-25 206890db:
 *   Unchained & Rovastar - Wormhole Pillars (Hall of Shadows mix)
 *   Unchained - Rewop
 *   Unchained - Unified Drag 2
 * 2026-08-25 8e0f3c43:
 *   shifter - dark tides bdrv mix 2
 * 2026-12-08:
 *   martin - mucus cervix
 */
export const MILKDROP_PRESET_NAMES = [
  '_Aderrasi - Wanderer in Curved Space - mash0000 - faclempt kibitzing meshuggana schmaltz (Geiss color mix)',
  '_Mig_049',
  '_Mig_085',
  '$$$ Royal - Mashup (197)',
  '$$$ Royal - Mashup (220)',
  '$$$ Royal - Mashup (431)',
  'Aderrasi - Potion of Spirits',
  'Aderrasi - Songflower (Moss Posy)',
  'Aderrasi - Storm of the Eye (Thunder) - mash0000 - quasi pseudo meta concentrics',
  'An AdamFX n Martin Infusion 2 flexi - Why The Sky Looks Diffrent Today - AdamFx n Martin Infusion - Tack Tile Disfunction B',
  'Cope - The Neverending Explosion of Red Liquid Fire',
  'cope + martin - mother-of-pearl',
  // U+2032 prime in Krash's -- pack key, not an ASCII apostrophe
  'Eo.S. - glowsticks v2 05 and proton lights (+Krash′s beat code) _Phat_remix02b',
  'Eo.S. + Phat - cubetrace - v2',
  'Eo.S. + Zylot - skylight (Stained Glass Majesty mix)',
  'fiShbRaiN + Flexi - witchcraft 2.0',
  'Flexi - alien fish pond',
  'Flexi - area 51',
  'flexi - bouncing balls [double mindblob neon mix]',
  'Flexi - infused with the spiral',
  'Flexi - mindblob [shiny mix]',
  'Flexi - mindblob mix',
  'flexi - mom, why the sky looks different today',
  'flexi - patternton, district of media, capitol of the united abstractions of fractopia',
  'Flexi - predator-prey-spirals',
  'Flexi - smashing fractals [acid etching mix]',
  'flexi - swing out on the spiral',
  // pack key keeps the trailing space
  'Flexi - truly soft piece of software - this is generic texturing (Jelly) ',
  'flexi - what is the matrix',
  'flexi + amandio c - organic [random mashup]',
  'flexi + amandio c - organic12-3d-2.milk',
  'Flexi + amandio c - piercing 05 - Kopie (2) - Kopie',
  'flexi + fishbrain - neon mindblob grafitti',
  'flexi + geiss - pogo cubes vs. tokamak vs. game of life [stahls jelly 4.5 finish]',
  'Flexi + Martin - astral projection',
  'Flexi + Martin - cascading decay swing',
  'Flexi + stahlregen - jelly showoff parade',
  'Flexi, fishbrain, Geiss + Martin - tokamak witchery',
  'Flexi, martin + geiss - dedicated to the sherwin maxawow',
  'Fumbling_Foo & Flexi, Martin, Orb, Unchained - Star Nova v7b',
  'Geiss - Reaction Diffusion 2',
  'Geiss - Spiral Artifact',
  'Geiss - Thumb Drum',
  'Geiss + Flexi + Martin - disconnected',
  'Geiss, Flexi + Stahlregen - Thumbdrum Tokamak [crossfiring aftermath jelly mashup]',
  'Goody - The Wild Vort',
  'high-altitude basket unraveling - singh grooves nitrogen argon nz+',
  'Idiot - Star Of Annon',
  'Krash + Illusion - Spiral Movement',
  'Martin - acid wiring',
  'martin - angel flight',
  'martin - another kind of groove',
  'martin - bombyx mori',
  'martin - castle in the air',
  'martin - chain breaker',
  'Martin - charisma',
  'martin - disco mix 4',
  'martin - extreme heat',
  'martin - frosty caves 2',
  'martin - fruit machine',
  'martin - ghost city',
  'martin - glass corridor',
  'martin - infinity (2010 update)',
  'Martin - liquid arrows',
  'martin - mandelbox explorer - high speed demo version',
  'Martin - QBikal - Surface Turbulence IIb',
  'martin - reflections on black tiles',
  'martin - stormy sea (2010 update)',
  'martin - The Bridge of Khazad-Dum',
  'martin - witchcraft reloaded',
  'martin [shadow harlequins shape code] - fata morgana',
  'martin + flexi - diamond cutter [prismaticvortex.com] - camille - i wish i wish i wish i was constrained',
  'martin, flexi, fishbrain + sto - enterstate [random mashup]',
  'Milk Artist At our Best - FED - SlowFast Ft AdamFX n Martin - HD CosmoFX',
  'ORB - Waaa',
  'Phat+fiShbRaiN+Eo.S_Mandala_Chasers_remix',
  'Rovastar - Oozing Resistance',
  'sawtooth grin roam',
  'suksma - heretical crosscut playpen',
  'suksma - Rovastar - Sunflower Passion (Enlightment Mix)_Phat_edit + flexi und martin shaders - circumflex in character classes in regular expression',
  'suksma - uninitialized variabowl (hydroponic chronic)',
  // U+2032 prime in couldn't -- pack key, not an ASCII apostrophe
  'suksma - vector exp 1 - couldn′t not',
  "TonyMilkdrop - Leonardo Da Vinci's Balloon [Flexi - merry-go-round + techstyle]",
  "TonyMilkdrop - Magellan's Nebula [Flexi - you enter first + multiverse]",
  'yin - 191 - Temporal singularities',
  'Zylot - Paint Spill (Music Reactive Paint Mix)',
  'Zylot - Star Ornament',
  'Zylot - True Visionary (Final Mix)',
]

async function startmilkdrop(
  opts: MQ_VISUALIZER_PRESET_OPTS,
  name: string,
): Promise<MQ_VISUALIZER_PRESET_HANDLE> {
  const outcanvas = opts.canvas
  const outctx = outcanvas.getContext('2d')
  if (!outctx) {
    throw new Error('milkdrop needs 2d output canvas')
  }
  const blit = outctx

  const glcanvas = document.createElement('canvas')
  glcanvas.width = MQ_CANVAS_WIDTH
  glcanvas.height = MQ_CANVAS_HEIGHT

  const visualizer = butterchurn.createVisualizer(opts.audioctx, glcanvas, {
    width: MQ_CANVAS_WIDTH,
    height: MQ_CANVAS_HEIGHT,
  })

  let animframe: number | null = null
  let active = true

  function drawframe() {
    if (!active) {
      return
    }
    visualizer.render()
    blitvizcontrast(blit, glcanvas, opts.artwork)
    animframe = window.requestAnimationFrame(drawframe)
  }

  visualizer.connectAudio(opts.source)
  try {
    visualizer.setRendererSize(MQ_CANVAS_WIDTH, MQ_CANVAS_HEIGHT)

    const all = butterchurnPresets.getPresets()
    const preset = all[name]
    if (!preset) {
      throw new Error('milkdrop preset missing: ' + name)
    }
    visualizer.loadPreset(preset, 0)

    drawframe()

    return {
      stop: function () {
        active = false
        if (animframe) {
          window.cancelAnimationFrame(animframe)
          animframe = null
        }
        try {
          visualizer.disconnectAudio(opts.source)
        } catch {
          // already disconnected
        }
        const gl = glcanvas.getContext('webgl2') || glcanvas.getContext('webgl')
        if (gl) {
          const lose = gl.getExtension('WEBGL_lose_context')
          if (lose) {
            lose.loseContext()
          }
        }
      },
    }
  } catch (err) {
    try {
      visualizer.disconnectAudio(opts.source)
    } catch {
      // already disconnected
    }
    throw err
  }
}

export const MILKDROP_PRESETS: MQ_VISUALIZER_PRESET[] = []
for (let i = 0; i < MILKDROP_PRESET_NAMES.length; ++i) {
  const name = MILKDROP_PRESET_NAMES[i]
  MILKDROP_PRESETS.push({
    id: 'milkdrop:' + name,
    start: function (opts) {
      return startmilkdrop(opts, name)
    },
  })
}
