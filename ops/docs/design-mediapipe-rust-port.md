# Design: port mediapipe to Rust

**Status:** proposed — not started
**Goal:** Replace the Electron app in [`ops/mediapipe`](../mediapipe/README.md) with a native Rust binary that cafe cannot tell apart on the wire. It keeps the same `mp_` peer id, PeerJS signaling, `mediapipe/v1` messages, board TV calls, broadcast capture, and RTMP/eRTMP egress. It drops Chromium: no hidden renderer, no `captureStream`, no WebGL/WebAudio workarounds.

**Non-goals:** new protocol features, true eRTMP multitrack, Enhanced + Dual Format (still phase 2 of the compat matrix in [`local-media-helpers.mdx`](local-media-helpers.mdx)), and replacing yt-dlp / ffmpeg / deno (they stay as bundled sidecars).

## Current shape

About 10k lines of TypeScript.

| Layer | Files | Lines | Port difficulty |
|---|---|---|---|
| Main (Node) | `src/main/index.ts`, `lib/download.ts`, `lib/rtmpegress.ts`, `lib/ertmp.ts`, `lib/peerid.ts`, `lib/bins.ts` | ~3.1k | Mechanical |
| Shared | `src/shared/queue.ts`, `urlnormalize.ts`, `destinations.ts`, `ipc.ts` | ~1.4k | Mechanical |
| Renderer control | `ui/app.ts`, `ui/protocol.ts`, `ui/queue.ts`, `ui/playercallice.ts`, `ui/playervideocaps.ts` | ~3.0k | Rewrite (PeerJS + WebRTC) |
| Renderer media | `ui/playback.ts`, `streamcompositor.ts`, `vhspass.ts`, `statushud.ts`, `visualizer.ts`, `visualizerpresets/*`, `compositor.ts`, `audiobuses.ts` | ~2.4k | Rewrite (decode, draw, GPU, audio) |

Chromium currently supplies:

- WebRTC, including per-peer encoders and bandwidth estimation;
- `<video>` and `<audio>` decode;
- canvas 2D and the IBM EGA 8x14 webfont;
- WebGL, for three.js VHS and butterchurn Milkdrop;
- the WebAudio analyser and the `MediaStreamDestination` buses;
- `captureStream`.

Everything in that list is a dependency choice for the port.

## Wire contracts to preserve

These are the things cafe observes. Each one gets a golden fixture before Rust code depends on it.

1. **Peer id.** `mp-netid` seed + Alea hash, then `mp_...` ([`peerid.ts`](../mediapipe/src/main/lib/peerid.ts)). The port must be bit-exact with JavaScript double math and `>>> 0`. Vectors are generated from the TS implementation.
2. **userData location and formats.** `mp-netid`, `queue.json`, `destinations.json`, `cache/mediapipe/`, all under Electron `userData` for product name `Zed Cafe Mediapipe`. On macOS that is `~/Library/Application Support/Zed Cafe Mediapipe`; on Windows it is `%APPDATA%\Zed Cafe Mediapipe`. File formats do not change.
3. **PeerJS signaling.** WebSocket `wss://terminal.zed.cafe:443/peerjs?key=peerjs&id=<id>&token=<random>&version=1.5.5`. JSON messages: `OPEN`, `OFFER`, `ANSWER`, `CANDIDATE`, `LEAVE`, `EXPIRE`, `ERROR`, `ID-TAKEN`, `INVALID-KEY`. `HEARTBEAT` every 5s. Offer payload fields: `type` (`media` / `data`), `connectionId` (`mc_` / `dc_`), `metadata`, `label`, `serialization`, `reliable`, `sdp`. ICE is STUN only (`stun:stun.l.google.com:19302`, see [`peerserver.ts`](../mediapipe/ui/peerserver.ts)).
4. **DataConnection payloads.** Cafe calls `connect(peerid, { reliable: true })` ([`netterminal.ts`](../../zss/feature/netterminal.ts)), so PeerJS uses its default **BinaryPack** serialization. Chunking applies above 16300 bytes (`__peerData` envelopes), and `{ __peerData: { type: 'close' } }` is sent on close. Decision **D1** below removes BinaryPack.
5. **Call demux.** `metadata.purpose` is `boardtv` or `broadcast`; legacy `kind: 'mediaqueue'` still means board TV.
6. **Broadcast audio track roles.** Today [`host.ts`](../../zss/feature/mediapipe/host.ts) tags synth tracks `contentHint = 'music'` and TV tracks `'speech'`. **contentHint is local-only and is not signaled over WebRTC**, so mediapipe sees empty hints and [`wirecafecaptureaudio`](../mediapipe/ui/app.ts) actually demuxes by index. Decision **D2** makes the roles explicit.

## Decisions

| Id | Decision | Recommendation |
|---|---|---|
| D1 | DataConnection serialization | Cafe passes `serialization: 'json'` for mediapipe connects. PeerJS on the answering side picks the serializer from the offer, so this ships in phase 1 against the Electron app. The Rust side then only needs JSON and the chunker. |
| D2 | Broadcast audio roles | Add `audiotracks: ['synth', 'boardtv']` (in transceiver order) to the broadcast call `metadata`. Mediapipe maps roles by order and stops reading `contentHint`. Ship in phase 1, Electron reads it too. |
| D3 | WebRTC library | Spike first (phase 2a). Default pick is LiveKit `libwebrtc` (`webrtc-sys` prebuilt): Chrome's stack with encoders, bandwidth estimation, a jitter buffer, and decoded receive frames. The alternatives, `str0m` and `webrtc-rs`, are pure Rust but bring-your-own codecs and congestion control. |
| D4 | Board TV decode | In-process libav via `ffmpeg-next`, decode only, dynamically linked LGPL build. It gives real pause for the audience hold, a pts clock for the HUD progress bar, and no multi-pipe hacks on Windows. |
| D5 | VHS pass | CPU port with `rayon` in phase 2, budget at most 8 ms/frame at 640x420. If it is over budget on the Windows reference machine, move it into the phase 3 OpenGL context next to projectM. |
| D6 | Milkdrop | Keep, via libprojectM 4 (phase 3). |
| D7 | UI | Electron helper is always headless (no operator window). Rust port: optional `egui` status window; default no window / accessory Dock policy on macOS. |
| D8 | Egress transport | ffmpeg subprocess per destination (same as today) with two localhost TCP inputs (`-f rawvideo ... -i tcp://127.0.0.1:P?listen=1` and `-f s16le -ar 48000 -ac 2 -i tcp://...`), both with `-use_wallclock_as_timestamps 1`. This keeps cross-platform behavior without named pipes. |

## Crate layout

One cargo package at `ops/mediapipe/core/` (binary `mediapipe`). The JSON-lines RPC and the egress modules exist in phase 1 so Electron main can call them.

```text
ops/mediapipe/core/
  Cargo.toml
  src/main.rs          flags, logging, single-instance lock, runtime
  src/paths.rs         userData + resources + sidecar bin resolution (bins.ts)
  src/store/           peerid (Alea), queue, destinations, urlnormalize
  src/fetch/           yt-dlp / ffprobe / deno download manager (download.ts)
  src/egress/          rtmp + ertmp ffmpeg jobs, twitch ingest config
  src/rpc.rs           phase 1 only: JSON-lines bridge for Electron main
  src/peer/            phase 2: signaling, dataconn (json + chunker), mediaconn
  src/media/           phase 2: decode, compositor, hud, vhs, viz, audiobus, tv, broadcast
  src/projectm/        phase 3: FFI + GL context
  src/ui/              phase 2: egui window
  tests/fixtures/      golden vectors generated from the TS implementation
```

Naming follows repo rules: `lowercaseoneword` functions and modules, `UPPER_SNAKE_CASE` consts.

## Phase 1 — Rust core behind Electron (about 4 weeks)

**Scope:** move the Node main-process logic into Rust. Electron main becomes a thin shell (window, `mqmedia://` protocol, `copy_text`, `write_video_frame`) and spawns `mediapipe --rpc --userdata <app.getPath('userData')> --resources <resourceroot>`. The renderer is unchanged. RGBA frame egress stays in Electron main this phase, because phase 2 replaces it entirely and porting it now is throwaway.

**Work:**

- `store`: peerid, queue (`mqqueue*` semantics), destinations, urlnormalize.
- `fetch`: `DownloadManager` (prep concurrency 4, registry, prune, cookies-from-browser, `warmejscache`, probe / batch probe / playlist expand, progress-line parsing, partial cleanup).
- `egress`: `buildrtmpargs` / `ertmp` client-config fetch (`reqwest`). Electron main still owns the ffmpeg child and frame writes, but asks the core for args.
- `rpc`: one request per `MQ_INVOKE_MAP` command (`{ id, cmd, args }` / `{ id, ok, result | error }`); events `mq-download-*`, `mq-prep-*`, `mq-probe-progress` as `{ event, payload }`.
- Cafe changes for **D1** and **D2**, verified against the Electron app.
- Golden fixtures: generate JSON vectors from the TS modules (peerid seeds, urlnormalize cases, yt-dlp arg sets per format try, queue add/pend/approve/shift sequences, ffmpeg arg lists). `cargo test` consumes them. Use a one-shot script in `/tmp`; do not commit generator scaffolding.

**Tooling (in place only):**

- `mediapipe:test` and `mediapipe:lint` handlers also run `cargo test` / `cargo clippy -- -D warnings` in `ops/mediapipe/core`.
- `mediapipe:build:desktop*` runs `cargo build --release` and stages the binary into `resources/bin` before electron-builder.
- No new tasks, jobs, or steps. GitHub `ubuntu-latest` and `windows-latest` images ship rustup. Confirm on the first PR; if a toolchain step turns out to be required, stop and ask.

**Exit criteria:**

- The Electron app with the Rust core passes the existing manual queue flow (`#media`, `#queue`, `#watch <url>`, skip/clear/limit/approve, prep badges, cache clear).
- The same `mp_` id appears after upgrade; `queue.json` and `destinations.json` round-trip unchanged.
- The media-queue Jest suites have cargo equivalents passing on the same vectors.

## Phase 2 — Rust media plane, Electron removed (about 8–10 weeks)

### 2a. Peer layer + library spike (2–3 weeks)

- Spike D3 with the default library and one pure-Rust option against a real cafe tab. The pass bar:
  - signaling open and heartbeat;
  - a JSON DataConnection carrying a `mediapipe:queue:snapshot` larger than 16300 bytes;
  - a `boardtv` call answered with a 640x420 test pattern plus a tone, visible in cafe;
  - a `broadcast` call received with decoded video and two audio tracks;
  - ICE disconnect detected within `PLAYER_CALL_DISCONNECT_MS`.
- Signaling: `tokio-tungstenite` + `serde`. Reconnect on `disconnected`, then a full restart after `SIGNAL_RECONNECT_WAIT_MS`, mirroring `startpeerasync`.
- DataConnection: JSON serializer, chunk reassembly, the close envelope, and a single active session connection (`wiredataconnection` semantics).
- MediaConnection: parse `metadata` from the offer, answer with send-only (board TV) or receive-only (broadcast) transceivers, and forward candidates.
- Port `playercallpcreason` drop timers and the video caps (3000 kbps, 30 fps via sender parameters).

### 2b. Board TV (3 weeks)

- Decode (D4): one decoder per playing item, output 640x420 RGBA (contain-fit happens in the compositor) plus 48 kHz stereo PCM. The audio sample clock is the master; video frames are presented by pts.
- Audience hold and keepalive: pause the decoder when no player call is `up`, resume on the first `up`. Same rules as `playback.ts`, without the Chromium autoplay and visibility workarounds.
- Compositor + HUD: `tiny-skia`. Rasterize the EGA font from [`IBMEGA8x14.woff`](../mediapipe/ui/fonts/IBMEGA8x14.woff) with `fontdue` at the HUD sizes (28/20/24 px), and port `statushud.ts` layout, colors, and the progress bar. Lockstep constants with `BOARD_TV_COMPOSITOR` in zss remain the contract (`MQ_CANVAS_WIDTH` x `MQ_CANVAS_HEIGHT`).
- VHS (D5): port the `vhspass.ts` fragment shader (YIQ, tape wave, crease, bottom border noise, gain 1.42, 256 noise texture, 640x480 virtual resolution) to a per-pixel CPU kernel. Add a golden-image test comparing against frames captured from the three.js version, with tolerance.
- Audio-only items: decode + artwork (`image` crate). An analyser emulating WebAudio (fftSize 2048, Blackman window, 0.8 smoothing, byte mapping between -100 and -30 dB) feeds the `classicbars` / `classicscope` ports of `vizshared.ts`. Milkdrop presets are skipped in the preset pool until phase 3.
- Fanout: one RGBA-to-I420 conversion per frame, pushed to one video source shared by all player peer connections. Under the default library each peer connection still encodes separately, same as Chromium today. A new joiner gets a keyframe through the library's PLI handling.

### 2c. Broadcast + egress (2–3 weeks)

- Receive the cafe capture call. Video arrives as decoded frames; audio arrives as decoded per-track PCM, with roles from **D2** metadata.
- Audio buses: live = synth + boardtv, VOD = synth only. A sample mixer replaces `audiobuses.ts`.
- Egress (D8): per enabled destination, ffmpeg with video plus live-bus audio. Dual Format adds a second output with a `crop` + `scale` vertical leg using `cropoffsetx`, replacing the `compositor.ts` 1920x1080 letterbox and 1080x1920 crop through an ffmpeg `filter_complex`.
- Fixes two current bugs as part of parity:
  - real audio reaches RTMP (today's `anullsrc` is removed);
  - frame timing is wallclock-stamped (today the 15 fps push in `pushbroadcastframe` is declared to ffmpeg as `-r 30`).
- eRTMP keeps the current single-track args; true multitrack stays out of scope.
- Status messages: `mediapipe:stream:status` with `streaming`, `enhanced`, `dualformat`, `cropoffsetx`, destinations without keys, and the compat blurb. Per-destination errors become `mp_dest_error` equivalents on the tape.

### 2d. Shell, UI, packaging, cutover (1–2 weeks)

- Startup echo: print `#media <id>` to stdout, copy it to the clipboard (`arboard`), and write `MP_PEER_ID_FILE` / the status file when set.
- Single-instance lock (`single-instance` crate or an OS lock file in userData).
- `egui` window (D7): peer id + copy, link status, players, queue list, cookies browser select, clear downloads with byte count, and a TV preview drawn from compositor RGBA. On macOS a headless run sets the accessory activation policy, so no Dock icon appears.
- Packaging: `cargo-packager` dmg (signed + notarized per [`desktop-signing.md`](desktop-signing.md)) and NSIS (SignPath), with sidecars in `resources/bin`. `mediapipe:build:desktop*` handlers and the existing release workflow step switch from electron-builder to cargo in place; the NSIS output path in `on-push-tag-release.yml` is updated in place.
- Cutover in one PR:
  - delete `src/main`, `src/preload`, `ui/`, electron and three/butterchurn/peerjs deps, and the `ops/tests/unit/media-queue` Jest suites whose subjects are gone;
  - remove the `^ops/mediapipe/(.*)$` mapper from `ops/jest.config.ts`;
  - update `ops/mediapipe/README.md` and `local-media-helpers.mdx`.

**Exit criteria:**

- Two cafe tabs (host + join) watch a queued YouTube video and an audio-only track through the Rust binary, with HUD and VHS visually matching the Electron build. Side-by-side screenshots go in the PR.
- `#broadcast start` to Twitch and to a custom RTMP destination plays back with synth and TV audio on the live output, and synth only on VOD.
- `#queue stop` keeps `#media` bound. Signaling loss reconnects without a new peer id.
- An idle headless binary with nothing playing uses well under 100 MB RSS; record the measured number in the PR.

## Phase 3 — Milkdrop via projectM (2–3 weeks)

- Link libprojectM 4 through its C API (`projectm_create`, `projectm_pcm_add_float`, `projectm_opengl_render_frame`, `projectm_load_preset_file`). Evaluate the existing `projectm` crate first; otherwise use a thin `bindgen` wrapper in `src/projectm/`. Ship it as a dynamic library next to the binary, since projectM is LGPL-2.1.
- OpenGL 3.3 core offscreen context: CGL on macOS, a hidden-window WGL context on Windows (`glutin`). Render to a 640x420 FBO, read back with `glReadPixels`, then port `contrastblit.ts` (contrast + artwork) into the compositor.
- Presets: projectM consumes original `.milk` files, not butterchurn JSON. Source the 70 names in `MILKDROP_PRESET_NAMES` from the original preset packs, vendor them under `ops/mediapipe/core/presets/` with license notes, and add a load test that every listed preset compiles. Drop names that fail and record them in the PR.
- If D5 missed its CPU budget, the VHS pass moves into this GL context.
- Build: projectM via CMake in the existing `mediapipe:build:desktop*` handlers, macOS arm64/x64 and Windows x64.

**Exit criteria:** audio-only items rotate through the classic and Milkdrop pools the same way `visualizer.ts` does today. Milkdrop renders non-black within 30 frames for every vendored preset on both platforms.

## Estimates

For one engineer experienced in Rust and media. These are rough, and the spike in 2a is the main uncertainty.

| Phase | Weeks | Biggest risk |
|---|---|---|
| 1 — core behind Electron | ~4 | Bit-exact peer id; yt-dlp progress parsing edge cases |
| 2a — peer layer | 2–3 | PeerJS / Chrome interop; library choice |
| 2b — board TV | ~3 | A/V clock + audience hold; VHS fidelity |
| 2c — broadcast + egress | 2–3 | Per-track audio roles; ffmpeg timing |
| 2d — shell + packaging | 1–2 | Signing / notarization of a new binary |
| 3 — projectM | 2–3 | Offscreen GL on Windows; `.milk` preset sourcing |
| **Total** | **~14–18** | |

## Risks

- **WebRTC interop.** Chrome-side changes (codec order, RTP header extensions) break pure-Rust stacks more often than libwebrtc. That is the main reason D3 defaults to libwebrtc.
- **Large native deps.** libwebrtc prebuilts, libav, and libprojectM each add build time and per-platform artifacts. Pin versions and cache them in the existing jobs, with no new jobs.
- **Licensing.** The bundled ffmpeg binary is a GPL build (libx264) and stays a separate executable. In-process libav (D4) and projectM must be LGPL dynamic builds.
- **Preset fidelity.** butterchurn and projectM render the same `.milk` differently in places. The curated list may change.
- **Data continuity.** Any path or format drift orphans users' peer ids and queues. Fixtures in phase 1 gate this.

## Open questions

- Linux: a ship target, or dev-only? It affects the GL context and packaging work in phases 2d and 3.
- Should the headed window stay a full control panel, or shrink to status + preview now that the CLI drives everything?
- Is a per-destination x264 encode acceptable long term, or should a follow-up move to one encode with the `tee` muxer, at the cost of per-destination error reporting?
