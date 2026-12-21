---
title: Synth
description: Synth docs -- play commands, then internals (signal path and module maps).
---

Commands and play notation stay in the front-end. DaisySP WASM renders the audio. Docs split into **Play** (what you type) and **Internals** (how audio is wired).

## Start here if you are writing music

1. [Synth voices](/synth/voices) — pick a voice, learn the knobs, paste an A/B recipe
2. [Effects](/synth/effects) — echo, reverb, distort, vibrato, and the other inserts
3. [Notation](/synth/playnotation) — how `#play` characters become notes (digits are drums)
4. [Scales](/synth/scales) — copy-paste `#play` lines by key and mode

In-game helper scroll opens voices, effects, and scales directly.

## Play

What you type: a voice, an effect insert, a scale, or the characters in a `#play` line.

- [Synth](/synth/voices) -- `#synth` voices and config keys
- [Effects](/synth/effects) -- echo, reverb, and the other voice FX
- [Notation](/synth/playnotation) -- how play text becomes notes
- [Scales](/synth/scales) -- `#play` lines for each scale and key

## Internals

Signal routing and the modules behind it.

### Signal path

- [Matrix](/synth/implementation-matrix) -- voices, FX, drums, and the main chain
- [Main chain](/synth/audiochain) -- play, drums, and TTS into the output
- [FX bus](/synth/parallel-fx-bus) -- serial voice FX inserts
- [Gain levels](/synth/gain-levels) -- every volume stage
- [Drums](/synth/drums) -- the drum kit
- [Recording](/synth/record-and-mp3) -- render to MP3

### Modules

- [Factory](/synth/factory) -- `createsynth` / `setupsynth`
- [Sources](/synth/source) -- voice source types
- [Source wiring](/synth/sourcefxsetup) -- 8 voices into FX groups
- [FX modules](/synth/fx-and-fxchannels) -- effect chain and sends
- [Note ticks](/synth/tickhandler) -- scheduled note / drum events
- [Algo FM](/synth/algosynth) -- 4-op routings (`algo0`–`algo7`)
- [Worklets](/synth/worklets) -- AudioWorklet processors
