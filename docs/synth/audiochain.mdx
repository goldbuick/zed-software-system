---
title: Main chain
description: Play, drums, TTS, sidechain, compressor, and razzle into the output.
---

Builds the global audio routing and processing chain for the synth.

## Signal Flow

```
playvolume ─────┐
               │
bgplayvolume ──┼──► sidechain ──► mix ──► maincomp ──► Part A (vib+chorus) ──► lim ──► #vol ──► sum ──► destination
ttsvolume ─────┤       ▲                                                                  ▲
               │       │                                                                  │
drums (#playvol x kDrumBusGain) ─┴───────┼────────────────── Part B hiss x kRazzleOutGain ─┘
                       │
drumaction / SC key ───┘
```

Stem faders are linear SAB (`vol/100`, mute `<= 0.001`). Drums track `#playvol` with relative `kDrumBusGain`. `#vol` is post-limiter linear master. Part A (vibrato+chorus) sits post-comp / pre-lim on the program path (scales with `#vol`). Part B (tape hiss) is additive after master so the bed does not scale with `#vol`.

## Components

### Main Compressor

- **Threshold:** -28 dB (Tone product)
- **Ratio:** 4:1
- **Attack / release:** 3 ms / 150 ms (RMS envelope detector; Tone product release)
- **Applied gain slew:** 8 ms attack / 150 ms release (`comp_gain_smooth`, separate from detector)
- **Parallel mix:** 100% wet (`kMainCompMix = 1`)
- **Knee:** 30 dB soft knee (Tone product `Compressor`; full width around threshold via `compressorskneedb`)
- **Silence guard:** When `|dry|` is below ~-80 dBFS, `comp_env` fast-decays so gain returns to unity before the next note
- **Purpose:** Dynamics on full post-sidechain mix (ducked play + bg + TTS + drums)
- **Tone reference:** `Tone.Compressor` -28 / 4 / 3 ms / 150 ms / knee 30
- **Daisy:** `maincompressor()` — detector (`comp_env`) + smoothed multiplier (`comp_gain_smooth`); SAB slot 3 bypasses for A/B renders (`yarn notepop:render:ab`)

### Sidechain Compressor

- **Threshold:** -42 dB
- **Ratio:** 5:1
- **Attack / detector hold / gain release:** 0.25 ms / 15 ms / 60 ms (`kScAttackSec` / `kScDetectorReleaseSec` / `kScReleaseSec`)
- **Mix / makeup:** 0.75 / **+5 dB** (`kScMix` / `kScMakeupDb`)
- **Sidechain sources:** bgplay + TTS @ -12 dB as level keys; clap/bass drum **onset** then `kScDrumKeyDb` (−20 dB)
- **Purpose:** Ducks `#play` when bg/TTS sound or drums hit (not bg/TTS/drum buses themselves)
- **Tone:** `SidechainCompressor` AudioWorklet — input 0 = play, input 1 = summed key bus; clap/bass feed `drumaction` before kit bus gain; bass MembraneSynth volume +8 on that path
- **Daisy:** `sidechainupdate()` is a peak-aware power follower. `drumsout()` taps clap with `kScDrumClapKeyDb` (+8) and bass with `kScDrumBassKeyDb` (+2) into `drumsidechain`; `sidechaindrumonset()` turns that tap into a fast-minus-slow onset so clap/bass tails do not hold the duck; `sidechainkey()` then applies `kScDrumKeyDb` (−20 dB). Bg/TTS stay `|x|` level keys. Audible kit still uses `kDrumGains` / `kDrumBassVolumeDb` / `kDrumBusGain`. SC keys do not go through `kDrumBusGain`. SAB slot 4 bypasses duck (`yarn sidechain:render:ab`, `?no_sc=1`). SAB slot 5 mutes the key only (`?no_sc_key=1`) — duck stays at idle makeup, no triggers. After mix+comp, **Part A** razzle modulation, then **Daisy Limiter** (SoftLimit 0.7, no makeup), then `#vol` master and **Part B** hiss (`kRazzleOutGain`) before `clamp +/-1`. SAB slot 7 / `?no_lim=1` bypasses the limiter for A/B.

### Razzle Chain

- **Part A (post-comp / pre-lim):** Vibrato (0.125 Hz, wet 0.02) + chorus (7 ms base delay, wet **0.25**) on the program path
- **Part B (post-master):** Tape hiss — pink noise × `kRazzleHissGain` × hiss-mod LFO, scaled by `kRazzleOutGain` (does not scale with `#vol`)

Full gain chart: [gain-levels.mdx](gain-levels.mdx).

### Daisy volume laws

| Bus | Law |
|-----|-----|
| Play / bg / TTS stems | linear SAB `vol/100` (`readplayvolume` / `readbgplayvolume` / `readttsvolume`) |
| Drums | `kDrumBusGain * readdrumvolume()` (= `#playvol`) |
| Master | linear `#vol/100` after limiter (`readmastervolume`) |
| Razzle Part A | `applyrazzlemodulation(comp)` on program path (scales with `#vol`) |
| Razzle Part B | `applyrazzlehiss() * kRazzleOutGain` added after master |

Boot SAB defaults: `#vol` **50**, stem trims **90**, `kDrumBusGain` **4.404**, `kRazzleOutGain` **0.1**. Level targets: play mid RMS **−12 dBFS**, drum peak **−14 dBFS** (bypassed dynamics). Drum SC onset taps clap/bass **before** `kDrumBusGain`.

### Web Audio output Gain

Live cafe only (not OfflineAudioContext): after the Daisy worklet, a fixed Web Audio `GainNode` at `WASM_WEBAUDIO_OUTPUT_GAIN` (**2**) feeds `AudioContext.destination`. Separate from WASM `#vol`.

### Broadcast Destination

When not in offline mode, `broadcastdestination` is a `MediaStreamAudioDestinationNode` for screen sharing or recording the synth output. It taps **after** the Web Audio output Gain so capture matches speaker level.

## Exports

- `createaudiochain()` — Factory function
- `AUDIO_CHAIN` — Return type
