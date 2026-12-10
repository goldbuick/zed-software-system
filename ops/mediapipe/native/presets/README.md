# Milkdrop presets

`.milk` files rendered by libprojectM 4 for audio-only board TV items. The
native helper loads every `*.milk` in this directory (`--presets`, default
`<resources>/presets`); each file's stem is its preset name (`milkdrop:<name>`).
The pool is classic bars x3 + classic scope x3 + every preset here once.
projectM loads preset textures from `textures/`.

Each preset has to pass the doctest gate in `tests/test_media.cpp`: it loads
without a projectM error and has a mean luma of at least 2/255 after 30 frames
of synthetic audio. After changing presets, run
`./build-peer/mediapipetests -tc="milkdrop*" -s` (about a minute) several
times; projectM output is time- and random-dependent, so drop presets that sit
near the threshold rather than ones that pass once.

## Sources and licenses

- `*.milk`: [presets-milkdrop-original](https://github.com/projectM-visualizer/presets-milkdrop-original)
  at `e03b83e` (the presets shipped with the last official Milkdrop release),
  CR/CRLF normalized to LF. 492 of its 552 presets are kept.
- `textures/`: [presets-milkdrop-texture-pack](https://github.com/projectM-visualizer/presets-milkdrop-texture-pack)
  at `6368812` (67 jpg).

Neither repo carries a license file. projectM's other preset packs state the
policy for both: Milkdrop presets were freely released without a license and are
treated as public domain, and projectM removes any preset whose author objects.

## Dropped (60)

projectM load error (11):
- Rozzor & Neuro - Starover (Semicolon Mix)
- Zylot & Idiot24-7 - Unknown Power Source
- martin - Thinking about you
- martin - disco mix 1
- martin - fruit machine
- martin - liquid gold
- martin - purple pulsator
- martin - sparky caleidoscope
- martin - the Dome ps2
- martin - the Dome ps3
- martin - the forge of Isengard

Below mean luma 3 in at least one of three gate runs (48):

- Bmelgren & Krash - Rainbow Orb Peacock (Lonely Signal Gone Mad Mix) (2.48)
- BrainStain-re entry (0.13)
- Eo.s and PieturP - AlienSpaceshipInvasion 2 (1.45)
- Eo.S. + Phat - chasers 11 sentinel C_poltergeist_mix response daemon (0.86)
- Eo.S. + Phat - chasers 18 hallway (1.13)
- Eo.S. - heater core C_Phat's_class + sparks_mix (1.73)
- Eo.S. - multisphere 01 B_Phat_Ra_mix (1.0)
- Eo.S. - pointfield 09 the gases beyond 85c (1.66)
- Eo.S. - tumbler demon mix high fps Phat_edit (1.65)
- fiShbRaiN + geiss - witchcraft (Stahl's Mirror Crossfire Mix) (1.04)
- fiShbRaiN - breakfast cruiser (1.51)
- fiShbRaiN - witchcraft (1.07)
- Flexi - age of shading chaos (0.0)
- Flexi - kaleidoscope template [commented composite shader] (1.66)
- Geiss - Explosion 2 (0.0)
- Geiss - Explosion 3 (0.01)
- Goody - Acid Angel - Fallen Angel (0.01)
- Goody - Need - Desire remix (0.0)
- Krash - interwoven (nightmare weft)_Phats_Maybe_Ill_Go_To_A_Party (1.68)
- martin - disco mix 4 (0.01)
- martin - hardcore mix 1 (0.0)
- martin - neon space ps2 (0.97)
- martin - neon space ps3 (1.32)
- martin - reflections on black tiles (0.33)
- ORB - Crysal Storm  (0.0)
- orb - fireworks - fusion (0.0)
- ORB - Fireworks Sparkle (0.0)
- ORB - Inferno (0.0)
- ORB - Planetary Alignment (0.0)
- ORB - Planetary Alignment Acid Burn (0.0)
- ORB - Quicksand (0.0)
- ORB - Starfish (1.22)
- Phat_Zylot_Eo.S. work with lines (0.96)
- raron - fourth state of Milkdrop 2 (0.01)
- Rovastar & Krash - Rainbow Deflection (0.67)
- Rovastar & Zylot - Crystal Ball (Many Visions Mix) (0.0)
- shifter & fiShbRaiN - witchcraft (i'm melting) (1.35)
- shifter + geiss - neon pulse (glow mix) (0.85)
- shifter - dark tides (eo.s+phat_whisps of doom mix) (0.05)
- shifter - digi (0.86)
- shifter - escape the worm - Eo.S. + Phat - Before_It_Eats_Your_Brain_Mix_v2 (0.8)
- shifter - liquid circuitry (0.0)
- shifter - robotopia (0.07)
- shifter - swarm (0.01)
- shifter - tumbling cubes (endless) radial blur (0.0)
- Stahlregen + Unchained - Psychedelic Flower Kung Fu (Corrupt) (0.0)
- Zylot - Building Block of color - Bitcore Tweak (0.46)
- Zylot - In death there is life (Geiss Layered Mix) (1.13)

Bimodal with random textures (one run at luma 1.8, others 60-124) (1):

- flexi - moebius transformation [random texture mix]
