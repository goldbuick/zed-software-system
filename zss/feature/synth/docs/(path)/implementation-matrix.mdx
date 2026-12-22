---
title: Matrix
description: Daisy voice, FX, drum, and main-chain implementation map.
---

How the DaisySP synth implements voices, FX, drums, and the main chain.

Related: [audiochain.md](audiochain.md), [drums.md](drums.md), [parallel-fx-bus.md](parallel-fx-bus.md), [CUTOVER.md](../../backend/CUTOVER.md). Player-facing param teaching: [voices](/synth/voices), [effects](/synth/effects).

## Runtime

```mermaid
flowchart LR
  synthCmd["#synth / #play / FX cmds"]
  sab["SharedArrayBuffer control"]
  daisy["DaisySP WASM"]
  synthCmd --> sab --> daisy
```

Playback boots through [`createsynthbackend`](../../backend/bootdaisysynth.ts), which only starts Daisy. DSP is C++ under [`native/zss/`](../../backend/native/zss/) with the WASM API in [`zss_daisy_synth.cpp`](../../backend/native/zss_daisy_synth.cpp) and the worklet in [`daisyengine.ts`](../../backend/daisyengine.ts). Shared SAB helpers live in [`backend/`](../../backend/).

**DaisySP modules in use:** `Oscillator`, `Adsr` (doot/sparkle/algo operators only), `Decimator`, `Svf`, `Phasor`, `Phaser`, `DelayLine`, `Chorus`, `WhiteNoise`, `DcBlock`, `OnePole`, `Autowah`, `StringVoice` (`#synth pluck` strike), `ModalVoice` (bells), and `SyntheticBassDrum` (tom). `#distort` is a tanh soft-clip in `fxdistort()`. Bass is a custom membrane. **`#synth env`** on play voices uses **`ZssLinearEnv`** (linear ADSR, note-on reset), not DaisySP `Adsr`. Envelope checks are `yarn task run ops:daisy:adsr-parity:test` (Jest `adsrenvcurve`). **`#synth string`** uses the SOS ensemble (saws + `Svf`/`OnePole`). **Voice FX** are serial inserts in `applyfxgroup()` ([parallel-fx-bus.md](parallel-fx-bus.md)). **Main compressor** is a Tone-shaped knee in `maincompressor()`. **Sidechain duck** is a custom power-domain envelope on the play bus. **`#reverb`** uses DaisySP-LGPL **ReverbSc** plus predelay and `tanh(wet × kReverbPostGain)`.

---

## Table 1 — Voice types (`SOURCE_TYPE`)

Enum: [`shared/sourcetype.ts`](../../shared/sourcetype.ts). Dispatch: `VoiceType` in [`zss_daisy_synth.cpp`](../../backend/native/zss_daisy_synth.cpp).

| ZSS name | Enum | DaisySP | Closest [DaisySP feature](https://github.com/electro-smith/DaisySP#-features) | Key files |
|----------|------|---------|-------------------------------------------------------------------------------|-----------|
| `sine`/`square`/…/`fat*` | `SYNTH` | `ZssLinearEnv` + `Oscillator` | Subtractive / FM | cpp `synthsource()` |
| `retro` | `RETRO_NOISE` | Custom LFSR tables + ADSR | Noise (custom) | `noisewave.ts` |
| `buzz` | `BUZZ_NOISE` | same, different LFSR tap | Noise | `noisemeta.ts` |
| `clang` | `CLANG_NOISE` | same | Noise | same |
| `metallic` | `METALLIC_NOISE` | same + amplitude norm | Noise | same |
| `hollow` | `HOLLOW_NOISE` | FFT hollow table | Noise (custom spectral) | `noisewave.ts` |
| `noise` | `WHITE_NOISE` | PRNG white table | Whitenoise (custom PRNG) | `noisewave.ts` |
| `bells` | `BELLS` | `ModalVoice` + sparkle + `voiceenv` | Physical modeling + FM sparkle; `SetFreq` × **1.66** so mode 0 tracks the played note | cpp `processvoice()` |
| `doot` | `DOOT` | `Oscillator` + `Adsr` | Drum / physical | cpp `dootvoice()` |
| `algo0`–`algo7` | `ALGO_SYNTH` | 4× `Oscillator` + 5× `Adsr` | FM (4-op routing) | [Algo FM](/synth/algosynth) |
| `string` | `STRING_VOICE` (algo 0) | SOS ensemble (`stringmachinevoice`) | Subtractive string-machine | cpp `stringmachinevoice()` |
| `pluck` | `STRING_VOICE` (algo 1) | `StringVoice` × `voiceenv` | Physical modeling | cpp `processvoice()` |
| `flute` / `clarinet` / `brass` | `WIND_VOICE` | `windvoice()` formant bank + breath burst | Subtractive + formants | cpp `zss_sosvoices.cpp` |
| `piano` | `PIANO_VOICE` | `pianovoice()` | FM / hammer model | cpp `zss_sosvoices.cpp` |
| `violin` | `BOWED_VOICE` | `bowedvoice()` delayed vibrato | Subtractive bowed | cpp `zss_sosvoices.cpp` |
| `steel` | `GUITAR_VOICE` | `guitarvoice()` + `StringVoice` | Physical modeling | cpp `zss_sosvoices.cpp` |
| `tonewheel` | `ORGAN_VOICE` | `organvoice()` scanner vibrato + drawbars | Additive drawbars | cpp `zss_sosvoices.cpp` |

**Removed named types** (not selectable): `drip`, `panpipe`, `epiano`, `timpani`, `viola`, `nylon`, and `drawbar` as a voice (`drawbar` remains a `#synth tonewheel` param). Allowlist: [`voiceconfig/validation.ts`](../../voiceconfig/validation.ts).

**SYNTH sub-modes** ([`wasmosctype.ts`](../../backend/wasmosctype.ts)): basic waves, pulse/PWM, AM, FM, fat.

---

## Table 2 — Voice FX

Serial inserts (wet/dry per effect). Vibrato is pitch modulation, not an insert. See [parallel-fx-bus.md](parallel-fx-bus.md) and [effects](/synth/effects).

| ZSS FX | Aliases | DaisySP | Key files |
|--------|---------|---------|-----------|
| `fc` | `fcrush` | `Decimator` | cpp `applyfxgroup()` |
| `echo` | — | `DelayLine` | cpp |
| `reverb` | — | **ReverbSc** + predelay (LGPL) | cpp |
| `autofilter` | — | `Svf` + `Phasor` | cpp |
| `vibrato` | — | Pitch cents + `fxvibratolfo` | cpp |
| `distortion` | `distort` | tanh soft-clip | cpp `fxdistort()` |
| `autowah` | — | `Autowah` | cpp |
| `phaser` | — | `Phaser` | cpp `fxphaser()` |

**Bus layout:** 4 groups via [`voicefxgroup.ts`](../../voicefxgroup.ts). SAB: [`wasmfxstate.ts`](../../backend/wasmfxstate.ts).

---

## Table 3 — Main chain

| Processor | Role | DaisySP | Key files |
|-----------|------|---------|-----------|
| Sidechain duck | Duck `#play` when bg/TTS/drums hit | Custom envelope + TTS key | cpp |
| Main compressor | Bus dynamics | Custom knee compressor | cpp `maincompressor()` |
| Razzle | Master character | Manual vibrato delay + `Chorus` + hiss | cpp |
| Output safety | Peak control | `Limiter` | cpp `zss_process()` |
| DC block | Master out | `DcBlock` | cpp `zss_process()` |
| Master trim | Level staging | **-10 dB trim**, 0 makeup (no comp); play **Tone volumetodb(20)**; drum **play × 1.35** | [`zss_daisy_synth.cpp`](../../backend/native/zss_daisy_synth.cpp) |

**Main compressor params:** threshold −28 dB, ratio 4:1, attack 3 ms, release 150 ms, knee 30 dB, applied GR slew 8 ms / 150 ms (Tone product).

**Sidechain params:** threshold −42 dB (power domain), ratio 5:1, attack 0.25 ms, detector hold 15 ms, gain release 60 ms, mix 0.75, makeup **+5 dB**; bg/TTS send −12 dB as level keys, drum send **−20 dB** (`kScDrumKeyDb`) after `sidechaindrumonset()`; clap key **+8 dB** (`kScDrumClapKeyDb`), bass key **+2 dB** (`kScDrumBassKeyDb`); onset gain **2.5** (`kScDrumOnsetGain`).

**FX wet:** linear `N/100` from [`wasmfxstate.ts`](../../backend/wasmfxstate.ts) (`on` → 0.5 for echo/reverb/autofilter/phaser, 1.0 for fc/distort/autowah). Serial inserts mix `in*(1-w)+processed*w`. Offline matrix: `yarn task run ops:daisy:level-stability:test:fxmatrix`.

```mermaid
flowchart LR
  play["play bus + voice FX"]
  duck["sidechain gain"]
  mix["+ bgplay + TTS + drums"]
  razz["razzle"]
  lim["clamp + dcblock"]
  out["master vol → output"]
  play --> duck --> mix --> razz --> lim --> out
  bg["bgplay"] --> scTrigger["sidechain trigger"]
  tts["TTS"] --> scTrigger
  drums["drums clap+bass onset"] --> scTrigger
  scTrigger --> duck
  bg --> mix
  tts --> mix
  drums --> mix
```

---

## Table 4 — Drums (12 IDs)

[DaisySP Drums](https://github.com/electro-smith/DaisySP/tree/master/Source/Drums/) where a class fits. Unmatched IDs stay custom. Drum fixtures are Daisy renders in `parity-metrics-daisy.json`.

| ID | Drum | DaisySP | Key files |
|----|------|---------|-----------|
| 0 | Tick | Custom noise + EQ | cpp `drumtick()` |
| 1 | Tweet | Custom noise + EQ | cpp `drumtweet()` |
| 2 | Cowbell | Custom dual square + bandpass | `drumcowbell()` |
| 3 | Clap | `WhiteNoise` + EQ | `drumclap()`; sidechain tap |
| 4 | Hi snare | Custom | cpp |
| 5 | Hi woodblock | Custom | `drumwoodblock(true)` |
| 6 | Low snare | Custom | cpp |
| 7 | Low tom | `SyntheticBassDrum` | cpp |
| 8 | Low woodblock | Custom | `drumwoodblock(false)` |
| 9 | Bass | Custom sine + expo pitch | `drumbass()`; sidechain tap |
| 10 | Crash | Custom modal cymbal | cpp `zss_drums.cpp` |
| 11 | Ride | Custom modal cymbal + ping | cpp `zss_drums.cpp` |

---

## Table 5 — DaisySP modules

| DaisySP category | Used | Notes |
|------------------|------|-------|
| `Oscillator` | Yes | Voices, FX LFOs, razzle, custom drums |
| `Fm2` | Struct only | Was `#synth epiano` tine; type removed (field may remain in native) |
| `Adsr` | Yes | Gated voices and algo operators |
| `Decimator`, `Svf`, `Phasor` | Yes | Voice FX |
| `DelayLine` | Yes | Echo |
| `Chorus` | Yes | Razzle chorus half |
| `WhiteNoise` | Yes | Drum noise via `drumnoise()` |
| `Limiter`, `DcBlock` | Yes | Master output |
| `StringVoice` | Yes | `#synth pluck`; `#synth string` is the SOS ensemble |
| `SyntheticBassDrum` | Yes | Tom (7); bass (9) is custom |
| `Compressor` (LGPL) | Yes | Main bus |
| `HiHat` | No | Tick and tweet stay custom |
| `KarplusString` (direct) | No | Used inside `StringVoice` |

---

## Primary source files

| Topic | Path |
|-------|------|
| Voice types | [`shared/sourcetype.ts`](../../shared/sourcetype.ts), [`zss_daisy_synth.cpp`](../../backend/native/zss_daisy_synth.cpp) |
| FX | [`zss_daisy_synth.cpp`](../../backend/native/zss_daisy_synth.cpp), [`wasmfxstate.ts`](../../backend/wasmfxstate.ts) |
| Master | [`zss_daisy_synth.cpp`](../../backend/native/zss_daisy_synth.cpp) |
| Drums | [`zss_drums.cpp`](../../backend/native/zss/zss_drums.cpp) |
| Build | [`build-daisy.sh`](../../backend/native/build-daisy.sh) |
| Backend boot | [`bootdaisysynth.ts`](../../backend/bootdaisysynth.ts) |
| Firmware | [`firmware/audio.ts`](../../../../firmware/audio.ts) |
