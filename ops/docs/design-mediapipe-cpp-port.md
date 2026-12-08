# Design: port mediapipe to C++

**Status:** proposed -- not started
**Goal:** Replace the Electron app in [`ops/mediapipe`](../mediapipe/README.md) with one **headless** native C++ binary that cafe cannot tell apart on the wire. It keeps the same `mp_` peer id, PeerJS signaling, `mediapipe/v1` messages (including `settings:*`), board TV calls, broadcast capture, and RTMP/eRTMP egress. It drops Chromium: no hidden renderer, no `captureStream`, no WebGL/WebAudio workarounds, and no operator UI.

**Non-goals:** new protocol features, true eRTMP multitrack, Enhanced + Dual Format (still phase 2 of the compat matrix in [`local-media-helpers.mdx`](local-media-helpers.mdx)), replacing yt-dlp / ffmpeg / deno (they stay as bundled sidecars), and any headed window or tray UI.

## Current shape

About 10k lines of TypeScript (Electron already always-headless).

| Layer | Files | Lines | Port difficulty |
|---|---|---|---|
| Main (Node) | `src/main/index.ts`, `lib/download.ts`, `lib/rtmpegress.ts`, `lib/ertmp.ts`, `lib/peerid.ts`, `lib/bins.ts` | ~3.1k | Mechanical |
| Shared | `src/shared/queue.ts`, `urlnormalize.ts`, `destinations.ts`, `ipc.ts` | ~1.4k | Mechanical |
| Renderer control | `ui/app.ts` (~2449), `ui/protocol.ts`, `ui/queue.ts`, `ui/playercallice.ts`, `ui/playervideocaps.ts` | ~3.0k | Rewrite (PeerJS + WebRTC) |
| Renderer media | `ui/playback.ts`, `streamcompositor.ts`, `vhspass.ts`, `statushud.ts`, `visualizer.ts`, `visualizerpresets/*`, `compositor.ts`, `audiobuses.ts` | ~2.4k | Rewrite (decode, draw, GPU, audio) |

Chromium currently supplies:

- WebRTC, including per-peer encoders and bandwidth estimation;
- `<video>` and `<audio>` decode;
- canvas 2D and the IBM EGA 8x14 webfont (HUD + marquees);
- WebGL, for three.js VHS and butterchurn Milkdrop;
- the WebAudio analyser and the `MediaStreamDestination` buses;
- `captureStream`.

Everything in that list is a dependency choice for the port.

## Headless only

The native binary never opens a window, shows a Dock icon, or has a tray icon or UI. This matches today's Electron behavior minus the hidden Chromium `BrowserWindow`. The cafe CLI is the only control surface:

`#media`, `#media cookies`, `#media clearcache`, `#media attach|stop|…`, `#watch`, `#broadcast`

**Stdout** is the operator surface. On peer open it prints `#media <id>` and copies that line to the clipboard (unchanged product contract). After that it prints ASCII status lines: link state, player joins and drops, queue changes, download/prep progress phases, and stream start/stop and per-destination errors. Stream keys are never printed.

**Env** keeps current names ([`README`](../mediapipe/README.md)):

| Env | Role |
|-----|------|
| `MP_PEER_ID` | Force PeerJS id |
| `MP_PEER_ID_FILE` | Write advertised peer id when signaling opens |
| `MP_NETID_FILE` | Sticky seed path (default userData `mp-netid`) |
| `MP_DESTINATIONS_FILE` | Destinations store path |
| `MQ_COOKIES_BROWSER` | Boot cookies browser |
| status-file hook | Today's `window.mqdev` status path becomes an env read by the binary |

**Settings persistence** (replaces renderer `localStorage` `mq-cookies-browser`):

- Cookies browser is set by `mediapipe:settings:cookies` and stored in userData `settings.json` as `{ "cookiesbrowser": "..." }`.
- Precedence: `MQ_COOKIES_BROWSER` at boot, then `settings.json`, then platform default (`firefox` on Windows, `chrome` elsewhere -- same as `defaultcookiesbrowser`).
- Cafe `#media cookies` overwrites the saved value.
- Chromium `localStorage` cannot be migrated (leveldb). The first native run uses env or the default until `#media cookies` is sent again.
- Clear downloads: `mediapipe:settings:cleardownloads` calls the ported `cleardownloads`. `settings:status` reports `cachebytes`. Automatic `prunequeuecache` is unchanged. No CLI flag.
- No TV preview: cafe is the viewer.

## Wire contracts to preserve

These are the things cafe observes. Each one gets a golden fixture before C++ code depends on it.

1. **Peer id.** `mp-netid` seed + Alea hash, then `mp_...` ([`peerid.ts`](../mediapipe/src/main/lib/peerid.ts)). The port must be bit-exact with JavaScript double math and `>>> 0`. Vectors are generated from the TS implementation.
2. **userData location and formats.** `mp-netid`, `queue.json`, `destinations.json`, `settings.json`, `cache/mediapipe/`, under product name `Zed Cafe Mediapipe` (`appId` `cafe.zed.mediapipe`). On macOS: `~/Library/Application Support/Zed Cafe Mediapipe`; on Windows: `%APPDATA%\Zed Cafe Mediapipe`. Queue/dest formats do not change.
3. **PeerJS signaling.** WebSocket `wss://terminal.zed.cafe:443/peerjs?key=peerjs&id=<id>&token=<random>&version=1.5.5`. JSON messages: `OPEN`, `OFFER`, `ANSWER`, `CANDIDATE`, `LEAVE`, `EXPIRE`, `ERROR`, `ID-TAKEN`, `INVALID-KEY`. `HEARTBEAT` every 5s. Offer payload fields: `type` (`media` / `data`), `connectionId` (`mc_` / `dc_`), `metadata`, `label`, `serialization`, `reliable`, `sdp`. ICE is STUN only (`stun:stun.l.google.com:19302`, see [`peerserver.ts`](../mediapipe/ui/peerserver.ts)).
4. **DataConnection payloads.** Cafe currently calls `connect(peerid, { reliable: true })` ([`netterminal.ts`](../../zss/feature/netterminal.ts)), so PeerJS defaults to **BinaryPack**. Chunking applies above 16300 bytes (`__peerData` envelopes); `{ __peerData: { type: 'close' } }` on close. Decision **D1** switches mediapipe connects to JSON.
5. **Call demux.** `metadata.purpose` is `boardtv` or `broadcast`; legacy `kind: 'mediaqueue'` still means board TV.
6. **Broadcast audio track roles.** Today [`host.ts`](../../zss/feature/mediapipe/host.ts) tags synth `contentHint = 'music'` and TV `'speech'`. **contentHint is local-only and is not signaled over WebRTC**, so mediapipe sees empty hints and [`wirecafecaptureaudio`](../mediapipe/ui/app.ts) demuxes by index. Decision **D2** makes roles explicit.
7. **Control protocol `mediapipe/v1`.** All message types in [`protocol.ts`](../../zss/feature/mediapipe/protocol.ts), including `mediapipe:settings:cookies`, `settings:cleardownloads`, `settings:get`, and `settings:status` (`cookiesbrowser`, `cachebytes`).

## Decisions

| Id | Decision | Recommendation |
|---|---|---|
| D1 | DataConnection serialization | Cafe passes `serialization: 'json'` for mediapipe connects. PeerJS on the answering side picks the serializer from the offer. Ships in phase 1 against Electron. Native side needs JSON + chunker only. |
| D2 | Broadcast audio roles | Add `audiotracks: ['synth', 'boardtv']` (transceiver order) to broadcast call `metadata`. Mediapipe maps by order and stops reading `contentHint`. Ship in phase 1; Electron reads it too. |
| D3 | WebRTC + signaling | `libdatachannel`: `rtc::WebSocket` to `terminal.zed.cafe`; answerer `rtc::PeerConnection` per offer; `H264RtpPacketizer` / `OpusRtpPacketizer`, `RtcpSrReporter`, `RtcpNackResponder`, `PliHandler` for IDR. Receive: H264/Opus depacketizers + `RtcpReceivingSession`. Answers limited to H264 (`packetization-mode=1`) and Opus 48k stereo. No send-side congestion control -- fixed **3000 kbps / 30 fps** matching [`playervideocaps.ts`](../mediapipe/ui/playervideocaps.ts). Spike gate (phase 2a): if cafe interop fails, pivot the design to prebuilt libwebrtc (design change, not a runtime fallback). |
| D4 | Codecs / license | MIT app ([`package.json`](../mediapipe/package.json)): openh264 (BSD) encode; libopus encode/decode; libav (avformat, avcodec, swscale, swresample) LGPL shared, **decode only**. No in-process x264. Bundled GPL ffmpeg stays a separate executable. |
| D5 | Windowless GL | Module `glcontext`: OpenGL 3.3 core, FBO-only (no default framebuffer / swap). `glad` for entry points. macOS: CGL (`CGLChoosePixelFormat` + `CGLCreateContext`) -- no NSApplication / Dock. Windows: WGL on a never-shown `CreateWindowEx`. Linux (dev): EGL surfaceless. |
| D6 | Compositor / HUD / VHS | NanoVG for contain-fit video, [`statushud.ts`](../mediapipe/ui/statushud.ts) (bars, progress, scrolling marquees with `nvgScissor`), and [`vizshared.ts`](../mediapipe/ui/visualizerpresets/vizshared.ts). Port [`vhspass.ts`](../mediapipe/ui/vhspass.ts) to GLSL 330 in `shaders/vhs.frag`. Output 640x420 FBO, PBO readback, RGBA to I420, openh264. Font: TTF converted once from [`IBMEGA8x14.woff`](../mediapipe/ui/fonts/IBMEGA8x14.woff), NanoVG stb_truetype. |
| D7 | Audio analysis | pffft or kissfft emulating AnalyserNode (fftSize 2048, Blackman, 0.8 smoothing, -100 to -30 dB byte map) per [`visualizer.ts`](../mediapipe/ui/visualizer.ts). |
| D8 | Milkdrop | libprojectM 4 into its own FBO in the same GL context. `contrastblit.ts` becomes a shader. No FFI layer. |
| D9 | Egress transport | One ffmpeg subprocess per destination; localhost TCP inputs (`-f rawvideo` / `-f s16le` or `-f h264` for passthrough) with `-use_wallclock_as_timestamps 1`. |
| D10 | Orchestration libs | `reproc` (yt-dlp / ffprobe / ffmpeg / deno); libcurl (Twitch `client-config`); nlohmann/json; `ada-url` (WHATWG parity with [`urlnormalize.ts`](../mediapipe/src/shared/urlnormalize.ts)); CLI11; `clip` (MIT clipboard, no window); userData lock (`flock` / `CreateMutex`). |

## Architecture

```mermaid
flowchart LR
  cafeTab[CafeTab] -->|PeerJS WS| signaling[rtcWebSocket]
  cafeTab -->|"DataChannel json"| control[ControlPlane]
  control --> store[Store queue destinations peerid settings]
  control --> fetch[Fetch yt-dlp via reproc]
  fetch --> decode[libav decode]
  decode --> gl["GL compositor NanoVG HUD VHS"]
  projectm[projectM FBO] --> gl
  gl --> enc["openh264 + opus"]
  enc -->|"H264 Opus tracks"| cafeTab
  cafeTab -->|"broadcast H264 Opus"| bcast[Broadcast receive]
  bcast --> mixer[Live VOD audio buses]
  bcast --> ffmpeg[ffmpeg per destination TCP inputs]
  mixer --> ffmpeg
  ffmpeg --> rtmp[RTMP eRTMP]
```

## Layout

`ops/mediapipe/native/` (future code; not created by this design note):

```text
ops/mediapipe/native/
  CMakeLists.txt
  CMakePresets.json
  vcpkg.json          # features: core (phase 1), media (phase 2/3)
  src/
    main.cpp
    paths.cpp / .h
    glcontext.cpp / .h
    store/            # peerid, queue, destinations, settings.json, urlnormalize
    fetch/            # DownloadManager
    egress/           # rtmp / ertmp arg builders + jobs
    rpc/              # phase 1 only: JSON-lines for Electron
    peer/             # signaling, dataconn, mediaconn
    media/            # decode, compositor, hud, vhs, viz, audiobus, tv, broadcast
    projectm/         # phase 3
  shaders/
  fonts/
  presets/
  tests/              # doctest + golden fixtures from TS (generator in /tmp)
```

No `ui/` directory. Naming: lowercaseoneword functions/variables, `UPPER_SNAKE_CASE` constants, PascalCase types, namespace `mediapipe` (see [naming-conventions](../../.cursor/rules/naming-conventions.mdc) and [`zss_voice.cpp`](../../zss/feature/synth/backend/native/zss/zss_voice.cpp)). clang-format via existing `ops:native:lint` by extending `collectcppfiles` in [`tasks/groups/ops/native.ts`](../../tasks/groups/ops/native.ts) to walk `ops/mediapipe/native` in scope `all` (in-place edit, not a new task).

## Packaging and CI continuity

Aligned with [`desktop-signing.md`](desktop-signing.md):

- **Windows:** CPack NSIS console installer under `ops/mediapipe/dist`, product name `Zed Cafe Mediapipe` (asset `Zed Cafe Mediapipe_*_x64-setup.exe`). Release job id **`mediaqueue-windows`**, env `MEDIAQUEUE_NSIS_DIR`, SignPath slug **`media-queue-nsis`** ([`.signpath/artifact-configuration-media-queue-nsis.xml`](../../.signpath/artifact-configuration-media-queue-nsis.xml)) stay as-is. Do not rename without an explicit ask.
- **macOS:** local ZIP (binary + `bin/` sidecars), no app bundle / no dmg. No public macOS release until Apple Developer ID exists; tag CI remains Windows SignPath only. Do not claim CI notarizes macOS today.
- Sidecar pins today ([`fetch-binaries.ts`](../mediapipe/scripts/fetch-binaries.ts)): yt-dlp `2026.12.06`, deno `v2.9.8`. Tasks: [`tasks/groups/mediapipe.ts`](../../tasks/groups/mediapipe.ts) (`mediapipe:build`, `mediapipe:build:desktop[:mac|:win]`, `mediapipe:dev`, `mediapipe:lint`, `mediapipe:test`).

## Phases

### Phase 1 -- C++ core behind Electron (~5 weeks)

Electron main spawns `mediapipe --rpc --userdata ... --resources ...` and talks JSON-lines per `MQ_INVOKE_MAP`. Port: `store` (peerid, queue, destinations, urlnormalize, **`settings.json`**), `fetch` ([`download.ts`](../mediapipe/src/main/lib/download.ts) `DownloadManager`), egress argument builders. RGBA frame writes stay in Electron this phase.

- Renderer reads cookies via RPC instead of `localStorage`, so persistence matches the native target from phase 1 onward.
- Ship **D1** and **D2** against Electron.
- Task handlers in place: `mediapipe:test` gains `ctest`; `mediapipe:lint` gains native clang-format; `mediapipe:build:desktop*` gains `cmake --build`. No new tasks, jobs, or workflow steps.
- Stop and ask if CI needs vcpkg caching steps.

**Exit:** Electron + Rust-core-style C++ RPC passes the manual queue flow; same `mp_` id / queue.json / destinations.json; golden vectors pass `ctest`.

### Phase 2 -- native media plane, Electron removed (~8 weeks)

**2a -- peer layer + spike.** Signaling open + heartbeat; JSON DataConnection with a `mediapipe:queue:snapshot` larger than 16300 bytes; `boardtv` answered with 640x420 test pattern + tone visible in cafe; `broadcast` received with video + two audio tracks; ICE disconnect within `PLAYER_CALL_DISCONNECT_MS`. Spike runs as the headless binary from a terminal; cafe tab is the only viewer.

**2b -- board TV.** libav decode, audio clock as master, audience hold, NanoVG HUD + marquees, VHS GLSL, classic visualizers, one shared encoder fanned to player tracks.

**2c -- broadcast + egress.** Pass received H.264 Annex-B to ffmpeg as `-f h264` (no in-process video decode); decode Opus; mix live/VOD buses. Dual Format via `filter_complex`. Fix current bugs as parity: real audio to RTMP (drop `anullsrc`); wallclock frame timing (today 15 fps push declared as `-r 30`).

**2d -- shell (~1 week).** Stdout status, env, CPack. Keep `mediaqueue-windows` / `MEDIAQUEUE_NSIS_DIR` / `media-queue-nsis`. Update [`desktop-signing.md`](desktop-signing.md) wording in place (Electron NSIS -> native NSIS); ask before any macOS CI upload. `mediapipe:dev` runs the native binary.

Single cutover PR: delete Electron `src/`, `ui/` (including dead [`ui/stream/legacy-ms-protocol.ts`](../mediapipe/ui/stream/legacy-ms-protocol.ts)), Electron deps, `ops/tests/unit/media-queue` Jest suites, and the `^ops/mediapipe` jest mapper. Update README, [`local-media-helpers.mdx`](local-media-helpers.mdx), and the launch hint in [`mediamenu.ts`](../../zss/feature/mediapipe/mediamenu.ts) if needed.

**Exit:** host + join cafe tabs watch queued video/audio through the native binary (HUD/VHS match Electron screenshots in the PR); `#broadcast start` to Twitch and custom RTMP has synth+TV on live and synth-only on VOD; `#media stop` keeps session `#media` bind; idle RSS recorded in the PR (target well under 100 MB).

### Phase 3 -- projectM (~1.5 to 2 weeks)

libprojectM 4 C API in the existing GL context. Source `.milk` files for `MILKDROP_PRESET_NAMES` (not butterchurn JSON); vendor under `presets/` with licenses; compile-test each; drop failures and list them in the PR. Dynamic LGPL projectM next to the binary.

**Exit:** audio-only items rotate classic + Milkdrop; every vendored preset renders non-black within 30 frames on macOS and Windows.

## Estimates

| Phase | Weeks | Biggest risk |
|---|---|---|
| 1 -- core behind Electron | ~5 | Async subprocess orchestration; bit-exact peer id |
| 2a -- peer layer | 2-3 | libdatachannel / Chrome interop; no congestion control |
| 2b -- board TV | ~3 | Windowless GL (CGL / WGL); VHS + marquee fidelity |
| 2c -- broadcast + egress | 2-3 | Track roles; ffmpeg timing |
| 2d -- shell + packaging | ~1 | SignPath slug continuity; signing docs |
| 3 -- projectM | 1.5-2 | projectM build on Windows; `.milk` sourcing |
| **Total** | **~13-16** | |

## Risks

- **CI time:** cold vcpkg builds of libav / libdatachannel / projectM. Prefer prebuilt LGPL shared ffmpeg dev packages via an in-place edit of [`fetch-binaries.ts`](../mediapipe/scripts/fetch-binaries.ts). Ask before adding cache workflow steps.
- **Memory safety:** JSON from any peer that knows the `mp_` id. Bound message sizes and chunk counts; doctest property cases for JSON + chunker.
- **NanoVG** upstream is dormant -- pin a vcpkg version; API surface used is small.
- **Licensing:** in-process libav and projectM must be LGPL dynamic; GPL ffmpeg remains out-of-process.

## Open questions

- Is Linux a release target, or dev-only? (Affects EGL packaging.)
- Keep one x264 encode per destination long term, or move to a single encode with the `tee` muxer (trades per-destination error reporting)?
