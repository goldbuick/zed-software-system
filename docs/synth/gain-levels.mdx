---
title: Gain levels
description: Every tweakable volume/gain stage in the live Daisy synth path.
---

Canonical inventory for the active WASM/Daisy synth. For routing narrative see
[audiochain.md](audiochain.md); for FX bus law see [parallel-fx-bus.md](parallel-fx-bus.md).

## Signal chain

```mermaid
flowchart LR
  subgraph voices [Voices]
    V0[play 0-1]
    V1[play 2-3]
    VBG[bgplay 4-7]
    DR[drums]
    TTS[tts]
  end

  V0 --> FX0["applyfxgroup 0"]
  V1 --> FX1["applyfxgroup 1"]
  VBG --> FX2["applyfxgroup 2"]

  FX0 --> PLAYSUM[play sum]
  FX1 --> PLAYSUM
  FX2 --> BG["bg x readbgplayvolume"]

  DR --> DRUM["drums x kDrumBusGain x readdrumvolume"]
  TTS --> FX3["applyfxgroup 3"]
  FX3 --> TTSL["tts x readttsvolume"]

  PLAYSUM --> SC["sidechain duck"]
  SC --> PB["play x readplayvolume"]
  BG --> MIX
  TTSL --> MIX
  DRUM --> MIX
  PB --> MIX

  MIX --> MC[main compressor]
  MC --> PARTA["Part A vib+chorus"]
  PARTA --> LIM[limiter no makeup]
  LIM --> MASTER["#vol master"]
  MASTER --> SUM[sum]
  PARTB["Part B hiss x kRazzleOutGain"] --> SUM
  SUM --> OUT["clamp +/-1"]
```

`#playvol` / `#bgvol` / `#ttsvol` push **raw** linear stem trims (no `#vol` premultiply). `#vol` is a post-limiter linear master. Drum stem tracks `#playvol` (`readdrumvolume` → `readplayvolume`); relative kit level is `kDrumBusGain`. Part A (vibrato+chorus) is post-comp / pre-lim and scales with `#vol`. Part B (tape hiss) is additive after master so the bed does not scale with `#vol`.

**Absolute targets** (sweep SAB: `#playvol` 90, `#vol` 100, maincomp/SC/lim bypass): play mid-window RMS **−12 dBFS**; drum stem peak **−14 dBFS**. Per-type `VOICE_LEVEL_VOLUME_DB` and `kDrumBusGain` are the drum-like multipliers that hit those targets.

## User faders (SAB `zss_main`, 0-100)

Defined in [`wasmmainsab.ts`](../../backend/wasmmainsab.ts). Mute floor: raw `<= 0.001` -> gain `0`. Linear law: `vol / 100`.

| Control | SAB slot | Default | Law | Notes |
|---------|----------|---------|-----|-------|
| `#vol` master | VOL (6) | **50** | linear after lim | Also scales board TV with `#mediavol` |
| `#playvol` | PLAY (0) | **90** | linear stem | Play + drums (`readplayvolume` / `readdrumvolume`) |
| `#bgvol` | BGPLAY (1) | **90** | linear stem | bgplay |
| `#ttsvol` | TTS (2) | **90** | linear stem | TTS sample |
| `#mediavol` | (HTML video) | **90** | linear `mediavol/100 * vol/100` | Board TV only |
| Voice `vol` | voice cfg | type table | `dbtoamp(vol_db)` | Per-type mult so mid RMS ≈ **−12 dBFS** ([`voicelevelvolume.ts`](../../backend/voicelevelvolume.ts) / [`targetlevel.ts`](../../backend/targetlevel.ts)); `#synthN vol` overrides |

CLI: [`zss/firmware/audio.ts`](../../../../firmware/audio.ts) (`#vol`, `#playvol`, `#bgvol`, `#ttsvol`, `#mediavol`).

## Master / bus constants (`zss_config.h`)

Parity-tuned values -- change only with `yarn task run ops:daisy:*:calibrate` or intentional re-tune.

| Constant | Value | Controls |
|----------|-------|----------|
| Main limiter | DaisySP `Limiter` @ 1 SoftLimit(0.7); **no makeup** | Safety `clamp +/-1` after master+Part B |
| `kRazzleOutGain` | **0.1** | Part B hiss bed only (post-master) |
| `kPlayBusGain` | **1.000** | Retired for live play (linear SAB); calibrate may rewrite |
| `kDrumBusGain` | **4.404** | Kit so drum peak ≈ **−14 dBFS** (gate drum−play **−2 ±2** dB vs play −12). Audible kit only; clap/bass SC taps stay pre-bus |
| `kVoiceOutGain` | **0.5** (−6 dB) | Post-FX voice output (flat trim after type-level normalize) |
| `kScMakeupDb` | **+5** | Sidechain makeup (Tone +24 buried kit; cafe ear) |
| `kScMix` | **0.75** | Sidechain wet mix (Tone product) |
| `kScAttackSec` / `kScDetectorReleaseSec` / `kScReleaseSec` | **0.00025** / 0.015 / 0.06 | Peak-aware detector; 0.25 ms duck onset; 15 ms detector hold; 60 ms gain recovery |
| SC key trims | bg/tts **-12 dB**, drums **`kScDrumKeyDb` (−20)** | Key bus only (`zss_main.cpp`) |
| `kScDrumBassKeyDb` | **+2** | Bass into SC only; audible kick stays `kDrumBassVolumeDb` |
| `kScDrumClapKeyDb` | **+8** | Clap into SC only so noise peaks duck play; audible clap stays `kDrumGains[3]` |
| SC clap/bass tap | pre-`kDrumGains` / `kDrumBusGain` | `drumsout()` — kit gain is audible-only |
| Drum SC key | fast-minus-slow onset | `sidechaindrumonset()` — tails do not hold duck; bg/TTS stay level keys |
| `kScDrumOnsetFastReleaseSec` / slow attack / slow release | **0.008** / 0.010 / 0.035 | Drum onset envelopes |
| `kScDrumOnsetGain` | **2.5** | Isolated clap/kick ear knob after onset |
| `kMainCompThresholdDb` | **-24** | Main compressor (was Tone −28) |
| `kMainCompRatio` | **4** | |
| `kMainCompKneeDb` | **30** | Soft knee (Tone `Compressor` knee) |
| `kMainCompMix` | **1.0** | Full wet GR |
| `kMainCompAttackSec` / `kMainCompReleaseSec` | 0.003 / 0.15 | RMS detector (Tone release 150 ms) |
| `kMainCompGainAttackSec` / `kMainCompGainReleaseSec` | 0.008 / 0.15 | applied GR slew (release matches Tone) |
| `kRazzleVibratoWet` | **0.02** | Part A post-comp / pre-lim |
| `kRazzleChorusWet` | **0.25** | Part A |
| `kRazzleHissGain` | **0.0007** | Part B tape hiss (post-master). About -3 dB from the prior 0.001 |

SAB bypass / control slots: COMP_BYPASS (3), SC_BYPASS (4), SC_KEY_MUTE (5), VOL (6), LIM_BYPASS (7) for offline A/B / live listen (`?no_comp=1`, `?no_sc=1`, `?no_sc_key=1`, `?no_lim=1`).

## FX insert chain (multi-FX)

Bus law (`zss_fx.cpp` `applyfxgroup`): serial inserts, each

```text
out = in * (1 - w) + processed(in) * w
```

Order: autofilter → autowah → fcrush → distort → phaser → echo → reverb.

| Knob | Value | File | Notes |
|------|-------|------|-------|
| `#fx on` echo, reverb, autofilter, phaser | wet **0.5** | `wasmfxstate.ts` | Mid insert |
| `#fx on` fc, distort, autowah | wet **1.0** | same | Full insert |
| `#fx on` vibrato | pitch scale **1.0** | same | Not a wet insert |
| `#fx 0-100` | `N/100` | same | Linear wet/dry |
| `kReverbPostGain` | **1.5** | `zss_config.h` | `tanh(wet * gain)` |
| Distortion drive | **tanh(in × drive) / tanh(drive)**, `drive = 1 + amt × 7` | `zss_fx.cpp` | Soft-clip insert after crush |
| Echo feedback default | **0.666** (clamp 0-0.95) | `wasmfxstate.ts` | |
| Reverb decay default | **2.5** | same | |

**Multi-FX loudness:** Each insert ducks dry by `(1 - w)` and feeds the next stage. `#reverb 100` puts the group output on the reverb tank. Stacking inserts can still raise peak/RMS; main comp and limiter catch that downstream.

## Per-voice / drum trims (`zss_config.h`)

| Constant | Value | Voice / use |
|----------|-------|-------------|
| `kSineVoiceGain` | 2.5 | `sine`, `amsine`, `fmsine` |
| `kSynthNoteOnDuckSec` / `kSynthNoteOnFadeSec` | 0.001 / 0.003 | Duck / fade floors |
| `kSynthNoteOnRampMaxSec` | 0.010 | `sine`, `amsine`, `fmsine` stretch each ramp to half a cycle, capped here |
| `kTriangleVoiceGain` / `kSawtoothVoiceGain` | 1.23 / 1.28 | Triangle / sawtooth (+ am/fm/fat carriers) |
| `kAmVoiceGain` | 2.0 | AM family makeup (not `amsine`) |
| `kFmVoiceGain` | 1.0 | FM (not `fmsine`; carrier amp 1.0 in `fmcarriersample`) |
| `kAlgoOpGain` | ~0.316 (-10 dB) | Algo ops |
| `kAlgoOutGain` | 0.95 | Algo out |
| `kNoiseVoiceGain` | 4.5 | Noise (with `kNoiseBaseExpr` 0.19) |
| `kLfsrVoiceBoost` | 1.6 | Non-soft chip |
| `kNoiseSoftGain` | 1.1 | Hollow / white soft tables |
| `kMetallicAmp` | 4 | Metallic table build |
| clang expression | 0.475 | `noisemetafor` (was 0.4) |
| `kStringMachineGain` / `kStringPluckGain` | 1.35 / 4.2 | String (`tanh(x*gain)` crest limit; accent 0.12; pitch-retrigger) |
| `kKarplusMaxDamping` | 0.85 | Cap for pluck/guitar (DaisySP >= 0.95 = infinite ring); note-off also via voiceenv |
| `kWindFluteGain` / `kWindClarinetGain` / `kWindBrassGain` | 3.11 / 1.79 / 2.5 | Selectable wind (`#synth flute`/`clarinet`/`brass`) |
| `kWindPanpipeGain` | 3.41 | Legacy native ( `#synth panpipe` removed) |
| `kWind*BreathCont` / `kWind*BreathBurst` | flute 0.04/0.42; clarinet 0.02/0.55; brass 0.04/0.60 | Louder short chiff (~45 ms); light sustain air |
| `kPianoVoiceGain` | 3.15 | `#synth piano` |
| `kTimpaniVoiceGain` | 0.70 | Legacy native (`#synth timpani` removed) |
| `kBowedVoiceGain` / `kGuitarVoiceGain` | 1.2 / 4.4 | Violin / steel (`tanh` after gain; pitch-retrigger) |
| `kOrganTonewheelGain` | 1.8 | Tonewheel organ (locked) |
| `kDootVoiceGain` | 1.15 | Doot |
| `kDripVoiceGain` / `kDripDettackSec` | 1.32 / 0.35 | Legacy native (`#synth drip` removed) |
| `kBellsVoiceGain` | 0.35 | Bells mix (cafe ear trim; was 0.49) |
| `kBellsModalTuneScale` | **1.66** | Bells `ModalVoice` SetFreq so mode 0 tracks the played note |
| `kDrumTickTrim` / `kDrumTweetTrim` | **1.0** / **1.0** | Hi-hat extras folded into flat gains |
| `kDrumGains[12]` | **0.05** each | Flat kit (−26 dB into bus before `kDrumBusGain`); with bus → peak ≈ **−14 dBFS** |
| `kDrumCowbellVolumeDb` | **0** | Was +8; cowbell matches flat gains |
| `kDrumBassVolumeDb` | **−6** | Audible kick trim on top of `kDrumGains[9]`; SC key stays ungained |

Native `k*VoiceGain` values above are waveform makeup inside DSP. **Effective loudness** is normalized on type select via per-type `volume` dB in [`voicelevelvolume.ts`](../../backend/voicelevelvolume.ts) so mid-window RMS hits **−12 dBFS** (`TARGET_LEVEL_DBFS`; `withlevelvolume` in `wasmvoiceconfig.ts`). Offline: `ops/lib/daisy-parity/voicelevelsweep.ts`. Base default remains **0** until a `#synth` type is selected.

## Web Audio shell

| Stage | Gain | File |
|-------|------|------|
| Worklet -> destination | `WASM_WEBAUDIO_OUTPUT_GAIN` (**2**) | `wasmmainchain.ts` |
| Broadcast tap | post-Gain, unity fan-out | `daisyengine.ts` |
| TTS into worklet | `GainNode = 1` | level in WASM `readttsvolume` |

Live graph: `worklet → Gain(2) → destination`, with MediaStream capture branched after the same Gain (not WASM `#vol`).

## What to tweak when

| Symptom | First knobs | Calibrate task |
|---------|-------------|----------------|
| Too loud at boot | `WASM_DEFAULT_PLAY_VOLUME`, `#vol` | -- |
| Multi-FX pile-up | `#fx on` wet, `#fx 0-100` | `ops:daisy:level-stability:test:fxmatrix` |
| Play vs drums balance | `kDrumBusGain`, `#playvol` | `ops:daisy:play-drum-balance:calibrate` |
| Idle play too hot / drums buried | `kScMakeupDb`, `kScMix` | `zss_config.h` |
| Kick duck too deep / clap duck too weak / slow duck onset | `kScDrumBassKeyDb`, `kScDrumClapKeyDb`, `kScAttackSec`, `kScDrumOnsetGain` | `zss_config.h` |
| Rapid clap-bass holds duck | drum onset envelopes, `kScDrumOnsetGain` | `zss_config.h` |
| Kick sits hot vs the rest of the kit | `kDrumBassVolumeDb` | `zss_config.h` |
| Player quick trim | `#vol`, `#playvol`, `#bgvol`, `#ttsvol`, `#mediavol`, `#fx N` | -- |

## Legacy / not live Daisy

[`wasmlevels.ts`](../../backend/wasmlevels.ts) exports Tone-parity constants (`WASM_PLAY_BUS_GAIN`, `WASM_DRUM_BUS_GAIN`, etc.) for archived Maxi/Tone math -- **not** the live Daisy bus gains in `zss_config.h`.
