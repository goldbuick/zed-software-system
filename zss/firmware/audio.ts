import { CHIP } from 'zss/chip'
import {
  apierror,
  bridgemainvol,
  bridgemediavol,
  synthbgplay,
  synthbgplayvolume,
  synthflush,
  synthmainvolume,
  synthplayvolume,
  synthrecord,
  synthtts,
  synthttsclearqueue,
  synthttsengine,
  synthttsinfo,
  synthttsqueue,
  synthttsvolume,
  synthvoice,
  synthvoicefx,
} from 'zss/device/api'
import { SOFTWARE } from 'zss/device/session'
import { iswasmosctypeconfig } from 'zss/feature/synth/backend/wasmosctype'
import { rejointonenotation } from 'zss/feature/synth/playnotation'
import { synthdebugtrace } from 'zss/feature/synth/synthdebugtrace'
import { SYNTH_DEFAULT_WAVE } from 'zss/feature/synth/synthdefaults'
import { SYNTH_NAMED_TYPES } from 'zss/feature/synth/voiceconfig/validation'
import { storevolumeconfig } from 'zss/feature/synth/volumeconfig'
import { write } from 'zss/feature/writeui'
import { createfirmware } from 'zss/firmware'
import {
  FX_FIRST_ARG_KEYWORDS,
  SYNTH_ALGO_OSC_WAVE_KEYWORDS,
  SYNTH_BASIC_WAVE_KEYWORDS,
  SYNTH_CONFIG_KEYWORDS,
  SYNTH_WAVE_COMMAND_NAMES,
  TTS_ENGINE_KEYWORDS,
  TTS_FISH_MODEL_KEYWORDS,
} from 'zss/firmware/autocompleteconstants'
import { isnumber, ispresent, isstring } from 'zss/mapping/types'
import { memorytickerelementkey } from 'zss/memory/boardtickers'
import { memoryelementtotickerprefix } from 'zss/memory/rendering'
import {
  memorymergesynthvoice,
  memorymergesynthvoicefx,
  memoryqueuesynthplay,
} from 'zss/memory/synthstate'
import { mapstrcategory } from 'zss/words/category'
import { mapstrcollision } from 'zss/words/collision'
import { mapstrcolor } from 'zss/words/color'
import { mapstrdir } from 'zss/words/dir'
import { READ_CONTEXT, readargs } from 'zss/words/reader'
import { ARG_TYPE, NAME, WORD } from 'zss/words/types'

/** Inlined desc for dynamically named audio commands (synth1–5, echo1–4, fcrush1–4, etc.). */
const AUDIO_CMD_DESC: Record<string, string> = {
  synth1: 'synth voice 1',
  synth2: 'synth voice 2',
  synth3: 'synth voice 3',
  synth4: 'synth voice 4',
  synth5: '#bgplay synth voices',
  echo1: 'for first 2 channels of #play',
  echo2: 'for last 2 channels of #play',
  echo3: 'for #bgplay',
  echo4: 'for #tts',
  fcrush1: 'crush for first 2 channels of #play',
  fcrush2: 'crush for last 2 channels of #play',
  fcrush3: 'crush for #bgplay',
  fcrush4: 'crush for #tts',
  autofilter1: 'for first 2 channels of #play',
  autofilter2: 'for last 2 channels of #play',
  autofilter3: 'for #bgplay',
  autofilter4: 'for #tts',
  reverb1: 'for first 2 channels of #play',
  reverb2: 'for last 2 channels of #play',
  reverb3: 'for #bgplay',
  reverb4: 'for #tts',
  distort1: 'for first 2 channels of #play',
  distort2: 'for last 2 channels of #play',
  distort3: 'for #bgplay',
  distort4: 'for #tts',
  vibrato1: 'for first 2 channels of #play',
  vibrato2: 'for last 2 channels of #play',
  vibrato3: 'for #bgplay',
  vibrato4: 'for #tts',
  autowah1: 'for first 2 channels of #play',
  autowah2: 'for last 2 channels of #play',
  autowah3: 'for #bgplay',
  autowah4: 'for #tts',
  phaser1: 'for first 2 channels of #play',
  phaser2: 'for last 2 channels of #play',
  phaser3: 'for #bgplay',
  phaser4: 'for #tts',
}

function dedupekeywords(words: readonly string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (let i = 0; i < words.length; ++i) {
    const word = words[i]
    if (seen.has(word)) {
      continue
    }
    seen.add(word)
    out.push(word)
  }
  return out
}

/** Type and wave names first, then config keys, so an empty `#synth` list leads with a selection. */
const SYNTH_FIRST_ARG_KEYWORDS = dedupekeywords([
  ...SYNTH_NAMED_TYPES,
  ...SYNTH_WAVE_COMMAND_NAMES,
  ...SYNTH_CONFIG_KEYWORDS,
])

const SYNTH_OSC_WHENFIRST = {
  modtype: [[], [...SYNTH_BASIC_WAVE_KEYWORDS]],
  modulationtype: [[], [...SYNTH_BASIC_WAVE_KEYWORDS]],
}

const SYNTH_ALGO_WHENFIRST = {
  osc1: [[], [...SYNTH_ALGO_OSC_WAVE_KEYWORDS]],
  osc2: [[], [...SYNTH_ALGO_OSC_WAVE_KEYWORDS]],
  osc3: [[], [...SYNTH_ALGO_OSC_WAVE_KEYWORDS]],
  osc4: [[], [...SYNTH_ALGO_OSC_WAVE_KEYWORDS]],
}

const SYNTH_ARGMETA = {
  byposition: [[...SYNTH_FIRST_ARG_KEYWORDS]],
  whenfirst: {
    ...SYNTH_OSC_WHENFIRST,
    ...SYNTH_ALGO_WHENFIRST,
  },
}

const FX_ARGMETA = { byposition: [[...FX_FIRST_ARG_KEYWORDS]] }

const TTSENGINE_ARGMETA = {
  byposition: [[...TTS_ENGINE_KEYWORDS]],
  whenfirst: {
    fish: [[], [], [...TTS_FISH_MODEL_KEYWORDS]],
  },
}

function handlesynthvoicefx(
  player: string,
  board: string,
  idx: number,
  fx: string,
  words: WORD[],
) {
  const [maybeconfig, maybevalue, ii] = readargs(words, 0, [
    ARG_TYPE.NUMBER_OR_STRING,
    ARG_TYPE.MAYBE_NUMBER_OR_STRING,
  ])
  // Lang splits `16n` into `16` + `n`; rejoin for delaytime Tone notation.
  const maybevaluerejoined =
    isstring(maybeconfig) && NAME(maybeconfig) === 'delaytime'
      ? rejointonenotation(maybevalue, words[ii])
      : maybevalue
  synthvoicefx(
    SOFTWARE,
    player,
    board,
    idx,
    fx,
    maybeconfig,
    maybevaluerejoined,
  )
  memorymergesynthvoicefx(board, idx, fx, maybeconfig, maybevaluerejoined)
}

function handlesynthplayvoicefx(
  player: string,
  board: string,
  fx: string,
  words: WORD[],
) {
  for (let group = 0; group < 2; group++) {
    handlesynthvoicefx(player, board, group, fx, words)
  }
}

function handlesynthvoice(
  player: string,
  board: string,
  idx: number,
  words: WORD[],
) {
  const [voiceorconfig, ii] = readargs(words, 0, [ARG_TYPE.NUMBER_OR_STRING])
  if (isnumber(voiceorconfig)) {
    synthvoice(SOFTWARE, player, board, idx, 'volume', voiceorconfig)
    memorymergesynthvoice(board, idx, 'volume', voiceorconfig)
    return
  }

  // check for a list of numbers
  const [configorpartials] = readargs(words, ii, [
    ARG_TYPE.MAYBE_NUMBER_OR_STRING,
  ])
  if (isnumber(configorpartials)) {
    const count = words.length - ii
    const argtypes = new Array<ARG_TYPE>(count).fill(ARG_TYPE.NUMBER)
    // @ts-expect-error argtypes ?
    const partials = readargs(words, ii, argtypes).slice(0, count)
    // Digit-suffix waves require an array (`fmsawtooth5 1`); keep a 1-list.
    const wavepartials =
      isstring(voiceorconfig) && iswasmosctypeconfig(voiceorconfig)
    const maybevalue =
      partials.length === 1 && !wavepartials ? partials[0] : partials
    synthvoice(SOFTWARE, player, board, idx, voiceorconfig, maybevalue)
    memorymergesynthvoice(board, idx, voiceorconfig, maybevalue)
  } else {
    const [maybevalue] = readargs(words, ii, [ARG_TYPE.MAYBE_NUMBER_OR_STRING])
    synthvoice(SOFTWARE, player, board, idx, voiceorconfig, maybevalue)
    memorymergesynthvoice(board, idx, voiceorconfig, maybevalue)
  }
}

function handleplaystr(chip: CHIP, words: WORD[]) {
  const [buffer] = readargs(words, 0, [ARG_TYPE.MAYBE_NAME])
  let withbuffer = ''
  if (isstring(buffer)) {
    const maybebuffer = chip.get(buffer)
    withbuffer =
      isstring(maybebuffer) &&
      !ispresent(mapstrcategory(maybebuffer)) &&
      !ispresent(mapstrcollision(maybebuffer)) &&
      !ispresent(mapstrcolor(maybebuffer)) &&
      !ispresent(mapstrdir(maybebuffer))
        ? maybebuffer
        : buffer
  }
  return withbuffer
}

function readttsticker(
  phrase: string,
): { tickerkey: string; tickertext: string } | undefined {
  const element = READ_CONTEXT.element
  if (!ispresent(element)) {
    apierror(
      SOFTWARE,
      READ_CONTEXT.elementfocus,
      'tts',
      'tts missing ticker key',
    )
    return undefined
  }
  const tickerkey = memorytickerelementkey(element)
  if (!isstring(tickerkey) || tickerkey.length === 0) {
    apierror(
      SOFTWARE,
      READ_CONTEXT.elementfocus,
      'tts',
      'tts missing ticker key',
    )
    return undefined
  }
  return {
    tickerkey,
    tickertext: `${memoryelementtotickerprefix(element)}${phrase}`,
  }
}

function handlebgplay(chip: CHIP, words: WORD[]) {
  synthbgplay(
    SOFTWARE,
    READ_CONTEXT.elementfocus,
    READ_CONTEXT.board?.id ?? '',
    handleplaystr(chip, words),
  )
}

export const AUDIO_FIRMWARE = createfirmware()
  .command(
    'ttsengine',
    [
      ARG_TYPE.MAYBE_STRING,
      ARG_TYPE.MAYBE_STRING,
      ARG_TYPE.MAYBE_STRING,
      'TTS engine and config (no args: list engines)',
    ],
    (_, words) => {
      const [engine, config, model] = readargs(words, 0, [
        ARG_TYPE.MAYBE_STRING,
        ARG_TYPE.MAYBE_STRING,
        ARG_TYPE.MAYBE_STRING,
      ])
      if (!ispresent(engine)) {
        write(
          SOFTWARE,
          READ_CONTEXT.elementfocus,
          'TTS engines: piper, supertonic, fish',
        )
        write(
          SOFTWARE,
          READ_CONTEXT.elementfocus,
          'fish: #ttsengine fish <api_key> [s2.1-pro-free|s2.1-pro|s2-pro|s1]',
        )
        write(
          SOFTWARE,
          READ_CONTEXT.elementfocus,
          'fish: #ttsengine fish (no key) or #tts config - show saved config',
        )
        return 0
      }
      synthttsengine(
        SOFTWARE,
        READ_CONTEXT.elementfocus,
        READ_CONTEXT.board?.id ?? '',
        engine,
        config ?? '',
        model ?? '',
      )
      return 0
    },
    TTSENGINE_ARGMETA,
  )
  .command(
    'tts',
    [
      ARG_TYPE.MAYBE_NUMBER_OR_STRING,
      ARG_TYPE.MAYBE_STRING,
      'text with voice (or clear queue)',
    ],
    (_, words) => {
      const [voice, phrase] = readargs(words, 0, [
        ARG_TYPE.MAYBE_NUMBER_OR_STRING,
        ARG_TYPE.MAYBE_STRING,
      ])
      if (ispresent(voice) && ispresent(phrase)) {
        const ticker = readttsticker(phrase)
        if (!ispresent(ticker)) {
          return 0
        }
        synthtts(
          SOFTWARE,
          READ_CONTEXT.elementfocus,
          READ_CONTEXT.board?.id ?? '',
          voice,
          phrase,
          ticker.tickerkey,
          ticker.tickertext,
        )
      } else if (isstring(voice)) {
        synthttsinfo(
          SOFTWARE,
          READ_CONTEXT.elementfocus,
          READ_CONTEXT.board?.id ?? '',
          voice,
        )
      } else {
        synthttsclearqueue(
          SOFTWARE,
          READ_CONTEXT.elementfocus,
          READ_CONTEXT.board?.id ?? '',
        )
      }
      return 0
    },
  )
  .command(
    'ttsqueue',
    [ARG_TYPE.NUMBER_OR_STRING, ARG_TYPE.STRING, 'TTS phrase'],
    (_, words) => {
      const [voice, phrase] = readargs(words, 0, [
        ARG_TYPE.NUMBER_OR_STRING,
        ARG_TYPE.STRING,
      ])
      const ticker = readttsticker(phrase)
      if (!ispresent(ticker)) {
        return 0
      }
      synthttsqueue(
        SOFTWARE,
        READ_CONTEXT.elementfocus,
        READ_CONTEXT.board?.id ?? '',
        voice,
        phrase,
        ticker.tickerkey,
        ticker.tickertext,
      )
      return 0
    },
  )
  .command('vol', [ARG_TYPE.NUMBER, 'main volume'], (_, words) => {
    const [volume] = readargs(words, 0, [ARG_TYPE.NUMBER])
    synthmainvolume(
      SOFTWARE,
      READ_CONTEXT.elementfocus,
      READ_CONTEXT.board?.id ?? '',
      volume,
    )
    bridgemainvol(SOFTWARE, READ_CONTEXT.elementfocus, volume)
    storevolumeconfig('vol', volume)
    return 0
  })
  .command(
    'playvol',
    [ARG_TYPE.NUMBER, 'linear play + drum stem'],
    (_, words) => {
      const [volume] = readargs(words, 0, [ARG_TYPE.NUMBER])
      synthplayvolume(
        SOFTWARE,
        READ_CONTEXT.elementfocus,
        READ_CONTEXT.board?.id ?? '',
        volume,
      )
      storevolumeconfig('playvol', volume)
      return 0
    },
  )
  .command('mediavol', [ARG_TYPE.NUMBER, 'board TV volume'], (_, words) => {
    const [volume] = readargs(words, 0, [ARG_TYPE.NUMBER])
    bridgemediavol(SOFTWARE, READ_CONTEXT.elementfocus, volume)
    return 0
  })
  .command('bgvol', [ARG_TYPE.NUMBER, 'bgplay volume'], (_, words) => {
    const [volume] = readargs(words, 0, [ARG_TYPE.NUMBER])
    synthbgplayvolume(
      SOFTWARE,
      READ_CONTEXT.elementfocus,
      READ_CONTEXT.board?.id ?? '',
      volume,
    )
    storevolumeconfig('bgvol', volume)
    return 0
  })
  .command('ttsvol', [ARG_TYPE.NUMBER, 'TTS volume'], (_, words) => {
    const [volume] = readargs(words, 0, [ARG_TYPE.NUMBER])
    synthttsvolume(
      SOFTWARE,
      READ_CONTEXT.elementfocus,
      READ_CONTEXT.board?.id ?? '',
      volume,
    )
    storevolumeconfig('ttsvol', volume)
    return 0
  })
  .command('play', [ARG_TYPE.MAYBE_NAME, 'music notes'], (chip, words) => {
    const board = READ_CONTEXT.board?.id ?? ''
    const buffer = handleplaystr(chip, words)
    synthdebugtrace('C1 play firmware', { board, buffer })
    memoryqueuesynthplay(board, buffer)
    return 0
  })
  .command(
    'bgplay',
    [ARG_TYPE.MAYBE_NAME, '#play but for sound effects'],
    (chip, words) => {
      handlebgplay(chip, words)
      return 0
    },
  )
  .command(
    'synth',
    ['all 4 channels of #play synth voices'],
    (_, words) => {
      // multi-voice changes only apply to #play
      const voicewords = words.length === 0 ? [SYNTH_DEFAULT_WAVE] : words
      for (let i = 0; i < 4; ++i) {
        handlesynthvoice(
          READ_CONTEXT.elementfocus,
          READ_CONTEXT.board?.id ?? '',
          i,
          voicewords,
        )
      }
      return 0
    },
    SYNTH_ARGMETA,
  )
  .command(
    'synthrecord',
    [ARG_TYPE.MAYBE_STRING, 'played note buffer to an mp3 file'],
    (_, words) => {
      const [filename] = readargs(words, 0, [ARG_TYPE.MAYBE_STRING])
      synthrecord(SOFTWARE, READ_CONTEXT.elementfocus, filename ?? '')
      return 0
    },
  )
  .command('synthflush', ['buffer of played notes'], () => {
    synthflush(SOFTWARE, READ_CONTEXT.elementfocus)
    return 0
  })
  .command(
    'echo',
    [
      ARG_TYPE.NUMBER_OR_STRING,
      ARG_TYPE.MAYBE_NUMBER_OR_STRING,
      'echo effect to all 4 channels of #play',
    ],
    (_, words) => {
      handlesynthplayvoicefx(
        READ_CONTEXT.elementfocus,
        READ_CONTEXT.board?.id ?? '',
        'echo',
        words,
      )
      return 0
    },
    FX_ARGMETA,
  )
  .command(
    'fcrush',
    [
      ARG_TYPE.NUMBER_OR_STRING,
      ARG_TYPE.MAYBE_NUMBER_OR_STRING,
      'frequency crush to all 4 channels of #play',
    ],
    (_, words) => {
      handlesynthplayvoicefx(
        READ_CONTEXT.elementfocus,
        READ_CONTEXT.board?.id ?? '',
        'fc',
        words,
      )
      return 0
    },
    FX_ARGMETA,
  )
  .command(
    'autofilter',
    [
      ARG_TYPE.NUMBER_OR_STRING,
      ARG_TYPE.MAYBE_NUMBER_OR_STRING,
      'autofilter to all 4 channels of #play',
    ],
    (_, words) => {
      handlesynthplayvoicefx(
        READ_CONTEXT.elementfocus,
        READ_CONTEXT.board?.id ?? '',
        'autofilter',
        words,
      )
      return 0
    },
    FX_ARGMETA,
  )
  .command(
    'reverb',
    [
      ARG_TYPE.NUMBER_OR_STRING,
      ARG_TYPE.MAYBE_NUMBER_OR_STRING,
      'reverb to all 4 channels of #play',
    ],
    (_, words) => {
      handlesynthplayvoicefx(
        READ_CONTEXT.elementfocus,
        READ_CONTEXT.board?.id ?? '',
        'reverb',
        words,
      )
      return 0
    },
    FX_ARGMETA,
  )
  .command(
    'distort',
    [
      ARG_TYPE.NUMBER_OR_STRING,
      ARG_TYPE.MAYBE_NUMBER_OR_STRING,
      'distortion to all 4 channels of #play',
    ],
    (_, words) => {
      handlesynthplayvoicefx(
        READ_CONTEXT.elementfocus,
        READ_CONTEXT.board?.id ?? '',
        'distort',
        words,
      )
      return 0
    },
    FX_ARGMETA,
  )
  .command(
    'vibrato',
    [
      ARG_TYPE.NUMBER_OR_STRING,
      ARG_TYPE.MAYBE_NUMBER_OR_STRING,
      'vibrato to all 4 channels of #play',
    ],
    (_, words) => {
      handlesynthplayvoicefx(
        READ_CONTEXT.elementfocus,
        READ_CONTEXT.board?.id ?? '',
        'vibrato',
        words,
      )
      return 0
    },
    FX_ARGMETA,
  )
  .command(
    'autowah',
    [
      ARG_TYPE.NUMBER_OR_STRING,
      ARG_TYPE.MAYBE_NUMBER_OR_STRING,
      'autowah to all 4 channels of #play',
    ],
    (_, words) => {
      handlesynthplayvoicefx(
        READ_CONTEXT.elementfocus,
        READ_CONTEXT.board?.id ?? '',
        'autowah',
        words,
      )
      return 0
    },
    FX_ARGMETA,
  )
  .command(
    'phaser',
    [
      ARG_TYPE.NUMBER_OR_STRING,
      ARG_TYPE.MAYBE_NUMBER_OR_STRING,
      'phaser to all 4 channels of #play',
    ],
    (_, words) => {
      handlesynthplayvoicefx(
        READ_CONTEXT.elementfocus,
        READ_CONTEXT.board?.id ?? '',
        'phaser',
        words,
      )
      return 0
    },
    FX_ARGMETA,
  )

// handle individual synth voices
for (let i = 0; i < 4; ++i) {
  AUDIO_FIRMWARE.command(
    `synth${i + 1}`,
    [AUDIO_CMD_DESC[`synth${i + 1}`]],
    (_, words) => {
      const bid = READ_CONTEXT.board?.id ?? ''
      handlesynthvoice(READ_CONTEXT.elementfocus, bid, i, words)
      return 0
    },
    SYNTH_ARGMETA,
  )
}

// handle bgplay synth voices
AUDIO_FIRMWARE.command(
  'synth5',
  [AUDIO_CMD_DESC.synth5],
  (_, words) => {
    // changes bgplay synth
    for (let i = 4; i < 8; ++i) {
      const bid = READ_CONTEXT.board?.id ?? ''
      handlesynthvoice(READ_CONTEXT.elementfocus, bid, i, words)
    }
    return 0
  },
  SYNTH_ARGMETA,
)

// handle synth fx configurations
for (let i = 0; i < 4; ++i) {
  const idx = i + 1
  const group = i
  AUDIO_FIRMWARE.command(
    `echo${idx}`,
    [
      ARG_TYPE.NUMBER_OR_STRING,
      ARG_TYPE.MAYBE_NUMBER_OR_STRING,
      AUDIO_CMD_DESC[`echo${idx}`],
    ],
    (_, words) => {
      const bid = READ_CONTEXT.board?.id ?? ''
      handlesynthvoicefx(READ_CONTEXT.elementfocus, bid, group, 'echo', words)
      return 0
    },
    FX_ARGMETA,
  )
    .command(
      `fcrush${idx}`,
      [
        ARG_TYPE.NUMBER_OR_STRING,
        ARG_TYPE.MAYBE_NUMBER_OR_STRING,
        AUDIO_CMD_DESC[`fcrush${idx}`],
      ],
      (_, words) => {
        const bid = READ_CONTEXT.board?.id ?? ''
        handlesynthvoicefx(
          READ_CONTEXT.elementfocus,
          bid,
          group,
          'fcrush',
          words,
        )
        return 0
      },
      FX_ARGMETA,
    )
    .command(
      `autofilter${idx}`,
      [
        ARG_TYPE.NUMBER_OR_STRING,
        ARG_TYPE.MAYBE_NUMBER_OR_STRING,
        AUDIO_CMD_DESC[`autofilter${idx}`],
      ],
      (_, words) => {
        const bid = READ_CONTEXT.board?.id ?? ''
        handlesynthvoicefx(
          READ_CONTEXT.elementfocus,
          bid,
          group,
          'autofilter',
          words,
        )
        return 0
      },
      FX_ARGMETA,
    )
    .command(
      `reverb${idx}`,
      [
        ARG_TYPE.NUMBER_OR_STRING,
        ARG_TYPE.MAYBE_NUMBER_OR_STRING,
        AUDIO_CMD_DESC[`reverb${idx}`],
      ],
      (_, words) => {
        const bid = READ_CONTEXT.board?.id ?? ''
        handlesynthvoicefx(
          READ_CONTEXT.elementfocus,
          bid,
          group,
          'reverb',
          words,
        )
        return 0
      },
      FX_ARGMETA,
    )
    .command(
      `distort${idx}`,
      [
        ARG_TYPE.NUMBER_OR_STRING,
        ARG_TYPE.MAYBE_NUMBER_OR_STRING,
        AUDIO_CMD_DESC[`distort${idx}`],
      ],
      (_, words) => {
        const bid = READ_CONTEXT.board?.id ?? ''
        handlesynthvoicefx(
          READ_CONTEXT.elementfocus,
          bid,
          group,
          'distort',
          words,
        )
        return 0
      },
      FX_ARGMETA,
    )
    .command(
      `vibrato${idx}`,
      [
        ARG_TYPE.NUMBER_OR_STRING,
        ARG_TYPE.MAYBE_NUMBER_OR_STRING,
        AUDIO_CMD_DESC[`vibrato${idx}`],
      ],
      (_, words) => {
        const bid = READ_CONTEXT.board?.id ?? ''
        handlesynthvoicefx(
          READ_CONTEXT.elementfocus,
          bid,
          group,
          'vibrato',
          words,
        )
        return 0
      },
      FX_ARGMETA,
    )
    .command(
      `autowah${idx}`,
      [
        ARG_TYPE.NUMBER_OR_STRING,
        ARG_TYPE.MAYBE_NUMBER_OR_STRING,
        AUDIO_CMD_DESC[`autowah${idx}`],
      ],
      (_, words) => {
        const bid = READ_CONTEXT.board?.id ?? ''
        handlesynthvoicefx(
          READ_CONTEXT.elementfocus,
          bid,
          group,
          'autowah',
          words,
        )
        return 0
      },
      FX_ARGMETA,
    )
    .command(
      `phaser${idx}`,
      [
        ARG_TYPE.NUMBER_OR_STRING,
        ARG_TYPE.MAYBE_NUMBER_OR_STRING,
        AUDIO_CMD_DESC[`phaser${idx}`],
      ],
      (_, words) => {
        const bid = READ_CONTEXT.board?.id ?? ''
        handlesynthvoicefx(
          READ_CONTEXT.elementfocus,
          bid,
          group,
          'phaser',
          words,
        )
        return 0
      },
      FX_ARGMETA,
    )
}
