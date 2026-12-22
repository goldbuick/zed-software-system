---
title: FX bus
description: Serial voice FX insert chain in Daisy.
---

DSP spec for per-group voice FX routing in `zss_daisy_synth.cpp`.

## Routing

- **4 FX groups** (play 0–1, play 2–3, bgplay, TTS) — see [voicefxgroup.ts](../../voicefxgroup.ts).
- Each group is a **serial insert chain**. Effect N hears the output of effect N-1.
- **Vibrato** is not an insert; it modulates pitch on play voices before the FX tap.
- TTS runs through group 3 (`#echo4` / `#reverb4` / …) before mix.

## Chain order

Time FX last:

```text
dry -> autofilter -> autowah -> fcrush -> distort -> phaser -> echo -> reverb -> group out
```

An insert at wet 0 bypasses the output. An insert at wet `w` mixes:

```text
out = in * (1 - w) + processed(in) * w
```

Delay and reverb state keep running while wet is 0 so turning the insert back on does not click.

## Insert levels

| Source | Range |
|--------|--------|
| `#fx off` / `0` | wet 0, bypass |
| `#fx on` | echo / reverb / autofilter / phaser **0.5**; fcrush / distort / autowah **1.0**; vibrato pitch scale **1.0** |
| `#fx 0–100` | linear wet `N/100` (clamped 0–1 in native) |

Bare `#echo` still writes play groups 0 and 1.

## Per-algorithm processors

- Autofilter: return the filtered sample (not a dry delta)
- Autowah: swept peak on the full chain sample so echo hears a wah'd voice with body
- Fcrush: sample-and-hold of the incoming chain signal
- Distortion: `tanh(in × drive) / tanh(drive)` with `drive = 1 + amt × 7` so wet 1 keeps the note
- Phaser: DaisySP `Phaser` (1-8 poles); `Process` is divided by pole count so wet stays near unity
- Echo: delay-line output; feedback stays on the delay write
- Reverb: DaisySP-LGPL **ReverbSc** + predelay; `tanh(wet × kReverbPostGain)` (**1.5**)
- Echo feedback clamp 0–0.95

Per-group processor state (`ZssFxGroup`) — `#echo1`…`#echo4` stay independent.

## Main bus (out of scope)

Sidechain duck → master compressor → Part A razzle → lim → `#vol` → Part B hiss — unchanged downstream of `applyfxgroup`.

## Regression

`yarn task run ops:daisy:level-stability:test:fxmatrix`:

- Peak vs `fxmatrix-dry` (≤6 dB), peak ≤ −0.5 dBFS
- Solo inserts: RMS must move vs dry; peak may drop (filters/crush). Diagnostic mix report in [`fxbusmetrics.ts`](../../backend/fxbusmetrics.ts)

`yarn fx-bus-metrics:test` — offline mix-vs-dry report (no Playwright).
