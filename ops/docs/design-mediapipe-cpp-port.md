# Design: port mediapipe to C++

**Status:** phase 1 exited (manual queue flow + `#broadcast start` dual audio verified on Electron + native RPC); phase 2a exited (libdatachannel PeerJS interop: JSON DataConnection >16k, boardtv H264+opus, broadcast 2-audio); phase 2b exited (headless `mediapipe` binary: libav decode, CGL/WGL + NanoVG HUD + VHS GLSL + classic viz, openh264/opus boardtv fan-out at 640x420 -- host+join A/V and HUD/VHS parity verified manually); phase 2c exited (manual `#broadcast start` verified on Twitch: enhanced dual live+VOD AAC and classic single AAC; broadcast receive -> libavcodec H264 + opus decode, contain-fit 1280x720 RGBA + live/VOD PCM over localhost TCP into one ffmpeg; Twitch v3 negotiate via libcurl with fail-loud enhanced; classic RTMP single live AAC; harness verified local RTMP A/V and Twitch v3 dual-audio negotiation). Phase 2d exited (classic broadcast black-screen report waived; harness classic output is non-black): Electron tree and its Jest suites removed; `mediapipe:*` tasks drive the native binary (`peer` / `windows` presets); CPack ZIP (macOS) / NSIS (Windows) with libav shared libs, `bin/` sidecars, and `fonts/` beside the executable (`--resources` default); one instance per userdata dir (`mediapipe.lock`); Windows release job caches vcpkg binaries on the GitHub Packages NuGet feed. Phase 3 exited (macOS manual check passed: audio-only items rotate classic + Milkdrop with textures at 30 fps; Windows gate waived until the next release build): libprojectM 4.1.8 (overlay port `native/ports/projectm` patches the final pass to draw into the caller-bound framebuffer) renders `milkdrop:<name>` presets into its own 640x420 texture, composited by NanoVG per `contrastblit.ts`; the full `presets-milkdrop-original` pack plus the Milkdrop texture pack is vendored under `native/presets/`; 492 of 552 presets pass the doctest load + non-black-at-30-frames gate on macOS (60 drops listed in `native/presets/README.md`). Links below into `ops/mediapipe/ui` and `src` point at the removed TypeScript helper (git history). Earlier phase 1 notes: `DownloadManager` ported to `fetch/downloadmanager.cpp`; D1 = keep BinaryPack (native codec + chunker done); D2 implemented
**Goal:** Replace the Electron app in [`ops/mediapipe`](../mediapipe/README.md) with one **headless** native C++ binary that cafe cannot tell apart on the wire. It keeps the same `mp_` peer id, PeerJS signaling, `mediapipe/v1` messages (including `settings:*` and `viz:*`), board TV calls, broadcast capture, and RTMP/eRTMP egress. It drops Chromium: no hidden renderer, no `captureStream`, no WebGL/WebAudio workarounds, and no operator UI.

**Parity baseline:** today's Electron helper after the 2026-03 iterations -- Twitch **eRTMP v3** dual live+VOD AAC, fixed **1280x720** RGBA egress, WHIP-parity cafe capture pump (visible path gated to 30 fps), **fail-loud** enhanced, static **ffmpeg 8+**. See [`local-media-helpers.mdx`](local-media-helpers.mdx) and [`ops/mediapipe/README.md`](../mediapipe/README.md).

**Non-goals:** new protocol features; Twitch Enhanced + Dual Format together (compat matrix phase 2); full multitrack **video** renditions; replacing yt-dlp / ffmpeg / deno (they stay bundled sidecars); any headed window or tray UI. Dual-AAC enhanced (live+VOD) **is** required parity -- not a non-goal.

## Current shape

About 11k lines of TypeScript (Electron already always-headless).

| Layer | Files | Lines (approx) | Port difficulty |
|---|---|---|---|
| Main (Node) | `src/main/index.ts`, `lib/download.ts`, `lib/ertmp.ts`, `lib/rtmpegress.ts`, `lib/rtmpargs.ts`, `lib/pcmpipe.ts`, `lib/ffmpegpath.ts`, `lib/ffmpegdualprobe.ts`, `lib/peerid.ts`, `lib/bins.ts` | ~3.8k | Mechanical |
| Shared | `src/shared/queue.ts`, `urlnormalize.ts`, `destinations.ts`, `ipc.ts`, `streamsize.ts`, `pcmaudio.ts` | ~1.5k | Mechanical |
| Renderer control | `ui/app.ts` (~2555), `ui/protocol.ts`, `ui/queue.ts`, `ui/playercallice.ts`, `ui/playervideocaps.ts` | ~3.0k | Rewrite (PeerJS + WebRTC) |
| Renderer media | `ui/playback.ts`, `streamcompositor.ts`, `vhspass.ts`, `statushud.ts`, `visualizer.ts`, `visualizerpresets/*`, `compositor.ts`, `audiobuses.ts`, `audiopcmbridge.ts` | ~2.7k | Rewrite (decode, draw, GPU, audio) |

Notable Electron modules the port must absorb (not in older spikes):

- [`ertmp.ts`](../mediapipe/src/main/lib/ertmp.ts) -- Twitch `api/v3/GetClientConfiguration`, minted auth + `clientConfigId`, fail-loud pick helpers
- [`ffmpegdualprobe.ts`](../mediapipe/src/main/lib/ffmpegdualprobe.ts) / [`ffmpegpath.ts`](../mediapipe/src/main/lib/ffmpegpath.ts) -- vendor ffmpeg major >= 8, dual-AAC FLV probe, `MP_FFMPEG`
- [`streamsize.ts`](../mediapipe/src/shared/streamsize.ts) -- fixed broadcast encode box 1280x720
- [`audiopcmbridge.ts`](../mediapipe/ui/audiopcmbridge.ts) -- AudioWorklet (or equivalent) PCM tap to main; live + optional VOD buses
- Cafe [`host.ts`](../../zss/feature/mediapipe/host.ts) -- WHIP-parity capture pump; visible `requestFrame` gated to 30 fps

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
| `MP_FFMPEG` | Override sidecar ffmpeg (must be major >= 8 for enhanced) |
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
2. **userData location and formats.** `mp-netid`, `queue.json`, `destinations.json`, `settings.json`, `cache/mediapipe/`, under product name `Zed Cafe Mediapipe` (`appId` `cafe.zed.mediapipe`). On macOS: `~/Library/Application Support/Zed Cafe Mediapipe`; on Windows: `%APPDATA%\Zed Cafe Mediapipe`. Queue/dest formats do not change. Encode prefs defaults today: `enhanced: true`, `dualformat: false`, `fps: 30`, `bitratek: 3500`.
3. **PeerJS signaling.** WebSocket `wss://terminal.zed.cafe:443/peerjs?key=peerjs&id=<id>&token=<random>&version=1.5.5`. JSON messages: `OPEN`, `OFFER`, `ANSWER`, `CANDIDATE`, `LEAVE`, `EXPIRE`, `ERROR`, `ID-TAKEN`, `INVALID-KEY`. `HEARTBEAT` every 5s. Offer payload fields: `type` (`media` / `data`), `connectionId` (`mc_` / `dc_`), `metadata`, `label`, `serialization`, `reliable`, `sdp`. ICE is STUN only (`stun:stun.l.google.com:19302`, see [`peerserver.ts`](../mediapipe/ui/peerserver.ts)).
4. **DataConnection payloads.** Cafe calls `connect(peerid, { reliable: true })` ([`netterminal.ts`](../../zss/feature/netterminal.ts)), so PeerJS uses **BinaryPack**. Chunking applies above 16300 bytes (`__peerData` envelopes); `{ __peerData: { type: 'close' } }` on close. Decision **D1** keeps this format and ports it natively.
5. **Call demux.** `metadata.purpose` is `boardtv` or `broadcast`; legacy `kind: 'mediaqueue'` still means board TV.
6. **Broadcast audio track roles.** `contentHint` is local-only and is not signaled over WebRTC, so roles travel as broadcast `metadata.audiotracks` (decision **D2**); [`wirecafecaptureaudio`](../mediapipe/ui/app.ts) demuxes by that index.
7. **Cafe capture contract.** Broadcast call video is a **1280x720** canvas with letterboxed game content; `captureStream(0)` + WHIP-parity pump (`BroadcastFrameClock` when hidden; R3F after-effect `requestFrame` when visible, **gated to 30 fps**). The native binary must tolerate that stream without assuming encode-follows-native-canvas-size.
8. **Control protocol `mediapipe/v1`.** All message types in [`protocol.ts`](../../zss/feature/mediapipe/protocol.ts), including `mediapipe:settings:*`, `mediapipe:stream:*`, and `mediapipe:viz:random` / `viz:status`.

## Decisions

| Id | Decision | Recommendation |
|---|---|---|
| D1 | DataConnection serialization | **Keep BinaryPack** on the wire (no cafe change). PeerJS 1.5.5 `json` does not chunk -- payloads >= 16300 bytes raise `MessageToBig` -- and `mediapipe:queue:snapshot` with 100 played entries + titles exceeds that. The native side ports `peerjs-js-binarypack` 2.x (`0xa0` raw / `0xb0` str, not msgpack) plus the `{__peerData, n, data, total}` chunker and `__peerData: {type: 'close'}` ([`native/src/peer/`](../mediapipe/native/src/peer/)), byte-checked against JS goldens. **Done** (codec + framer; wired to libdatachannel in phase 2a). |
| D2 | Broadcast audio roles | Broadcast call `metadata.audiotracks` lists `synth` / `boardtv` per audio track in cafe `addTrack` order ([`host.ts`](../../zss/feature/mediapipe/host.ts)). Mediapipe maps by index, no `contentHint`; missing or mismatched metadata is a link error. **Implemented** -- pending manual `#broadcast` check. |
| D3 | WebRTC + signaling | `libdatachannel`: `rtc::WebSocket` to `terminal.zed.cafe`; answerer `rtc::PeerConnection` per offer; `H264RtpPacketizer` / `OpusRtpPacketizer`, `RtcpSrReporter`, `RtcpNackResponder`, `PliHandler` for IDR. Receive: H264/Opus depacketizers + `RtcpReceivingSession`. Answers limited to H264 (`packetization-mode=1`) and Opus 48k stereo. No send-side congestion control -- fixed **3000 kbps / 30 fps** for **board-TV send** matching [`playervideocaps.ts`](../mediapipe/ui/playervideocaps.ts) (640x420). Do **not** apply those caps to broadcast RTMP bitrate (default 3500 kbps / 1280x720). Spike gate (phase 2a): if cafe interop fails, pivot the design to prebuilt libwebrtc (design change, not a runtime fallback). |
| D4 | Codecs / license | MIT app ([`package.json`](../mediapipe/package.json)): openh264 (BSD) encode; libopus encode/decode; libav (avformat, avcodec, swscale, swresample) LGPL shared, **decode only**. No in-process x264. Bundled GPL ffmpeg 8+ stays a separate executable (`MP_FFMPEG` override). |
| D5 | Windowless GL | Module `glcontext`: OpenGL 3.3 core, FBO-only (no default framebuffer / swap). `glad` for entry points. macOS: CGL (`CGLChoosePixelFormat` + `CGLCreateContext`) -- no NSApplication / Dock. Windows: WGL on a never-shown `CreateWindowEx`. Linux: **developer build only**, EGL surfaceless (not a release packaging target). |
| D6 | Compositor / HUD / VHS | NanoVG for contain-fit video, [`statushud.ts`](../mediapipe/ui/statushud.ts) (bars, progress, scrolling marquees with `nvgScissor`), and [`vizshared.ts`](../mediapipe/ui/visualizerpresets/vizshared.ts). Port [`vhspass.ts`](../mediapipe/ui/vhspass.ts) to GLSL 330 in `shaders/vhs.frag`. Board-TV output **640x420** FBO, PBO readback, RGBA to I420, openh264. Font: TTF converted once from [`IBMEGA8x14.woff`](../mediapipe/ui/fonts/IBMEGA8x14.woff), NanoVG stb_truetype. |
| D7 | Audio analysis | pffft or kissfft emulating AnalyserNode (fftSize 2048, Blackman, 0.8 smoothing, -100 to -30 dB byte map) per [`visualizer.ts`](../mediapipe/ui/visualizer.ts). |
| D8 | Milkdrop | libprojectM 4 into its own FBO in the same GL context. `contrastblit.ts` is a NanoVG composite (artwork underlay, 0.67 alpha, additive brightness lift). No FFI layer. |
| D9 | Egress transport | One ffmpeg subprocess per destination (product allows **one enabled dest**). Localhost TCP inputs first (`-f s16le` live, optional second VOD), then `-f rawvideo -pix_fmt rgba` on stdin at **1280x720** and encode fps. Twitch enhanced: dual-FLV probe + libcurl POST `https://ingest.twitch.tv/api/v3/GetClientConfiguration` (schema `2024-06-04`); publish URL uses minted `authentication` + `clientConfigId`; **fail loud** if probe or negotiate cannot grant dual VOD audio -- no classic fallback while enhanced is on. Classic Twitch / YouTube / TikTok / custom: single live AAC. Dual Format `filter_complex` is **deferred** until Electron ships it. |
| D10 | Orchestration libs | `reproc` (yt-dlp / ffprobe / ffmpeg / deno); libcurl (Twitch **v3** GetClientConfiguration); nlohmann/json; `ada-url` (WHATWG parity with [`urlnormalize.ts`](../mediapipe/src/shared/urlnormalize.ts)); CLI11; `clip` (MIT clipboard, no window); userData lock (`flock` / `CreateMutex`). |

## Architecture

```mermaid
flowchart LR
  cafeTab[CafeTab] -->|PeerJS WS| signaling[rtcWebSocket]
  cafeTab -->|"DataChannel json"| control[ControlPlane]
  control --> store[Store]
  control --> fetch[Fetch_ytdlp]
  fetch --> decode[libav_decode]
  decode --> gl[GL_compositor]
  projectm[projectM_FBO] --> gl
  gl --> enc[openh264_opus]
  enc -->|"boardtv tracks"| cafeTab
  cafeTab -->|"broadcast H264 Opus"| bcast[BroadcastReceive]
  bcast --> rgba[RGBA_1280x720]
  bcast --> mixer[Live_VOD_PCM]
  rgba --> ffmpeg[ffmpeg_child]
  mixer --> ffmpeg
  ffmpeg -->|"v3 eRTMP or classic"| rtmp[RTMP]
```

Board TV and broadcast sizes stay distinct: **640x420** openh264 to cafe players; **1280x720** RGBA into ffmpeg for RTMP.

## Layout

`ops/mediapipe/native/` (phase 1 dirs `store/`, `fetch/` pure yt-dlp helpers, `egress/`, `rpc/`, `peer/` BinaryPack codec exist; the rest is planned):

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
    egress/           # rtmp / ertmp v3 arg builders + jobs + dual-FLV probe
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
- **Linux:** developer builds only (see D5); not a release artifact.
- Sidecar pins today ([`fetch-binaries.ts`](../mediapipe/scripts/fetch-binaries.ts)): yt-dlp `2026.12.06`, deno `v2.9.8`, static ffmpeg **8+** (dual-AAC FLV). Tasks: [`tasks/groups/mediapipe.ts`](../../tasks/groups/mediapipe.ts) (`mediapipe:build`, `mediapipe:build:desktop[:mac|:win]`, `mediapipe:dev`, `mediapipe:lint`, `mediapipe:test`).

## Phases

### Phase 1 -- C++ core behind Electron (~5 weeks)

Electron main spawns `mediapipe --rpc --userdata ... --resources ...` and talks JSON-lines per `MQ_INVOKE_MAP`. Port: `store` (peerid, queue, destinations, urlnormalize, **`settings.json`**), `fetch` ([`download.ts`](../mediapipe/src/main/lib/download.ts) `DownloadManager`), egress argument builders (including Twitch **v3** URL assembly and fail-loud pick helpers from [`ertmp.ts`](../mediapipe/src/main/lib/ertmp.ts)). RGBA / PCM frame writes stay in Electron this phase. Dual-FLV probe still shells the sidecar ffmpeg the same way Electron does today.

- Renderer reads cookies via RPC instead of `localStorage`, so persistence matches the native target from phase 1 onward.
- Ship **D2** against Electron; **D1** needs no wire change (BinaryPack codec + chunker ported with goldens).
- Golden / `ctest` coverage for: urlnormalize predicates + queue dedupe keys + yt-dlp stdout parsers; yt-dlp download / probe / batch / playlist argv and `probeerrormessage`; bit-exact peer id; v3 publish URL (`authentication` into `url_template` + `clientConfigId`); fail-loud pick when enhanced lacks dual or negotiate; `buildrtmpegressargs` PCM-before-video ordering.
- Task handlers in place: `mediapipe:test` gains `ctest`; `mediapipe:lint` gains native clang-format; `mediapipe:build:desktop*` gains `cmake --build`. No new tasks, jobs, or workflow steps.
- Stop and ask if CI needs vcpkg caching steps.

**Exit:** Electron + C++ RPC passes the manual queue flow; same `mp_` id / queue.json / destinations.json; golden vectors pass `ctest`.

### Phase 2 -- native media plane, Electron removed (~8 weeks)

**2a -- peer layer + spike.** Signaling open + heartbeat; BinaryPack DataConnection with a chunked `mediapipe:queue:snapshot` larger than 16300 bytes; `boardtv` answered with 640x420 test pattern + tone visible in cafe; `broadcast` received with video + **two audio tracks** that can feed live/VOD PCM buses; ICE disconnect within `PLAYER_CALL_DISCONNECT_MS`. Spike runs as the headless binary from a terminal; cafe tab is the only viewer.

**2b -- board TV.** libav decode, audio clock as master, audience hold, NanoVG HUD + marquees, VHS GLSL, classic visualizers, one shared encoder fanned to player tracks at 640x420 / ~3000 kbps / 30 fps.

**2c -- broadcast + egress.** Receive cafe broadcast; produce **1280x720 RGBA @ encode fps** plus live (and optional VOD) s16le PCM; one ffmpeg child with TCP PCM inputs before RGBA stdin (match [`rtmpargs.ts`](../mediapipe/src/main/lib/rtmpargs.ts)). Twitch: dual-FLV probe + **v3 negotiate** + dual AAC when enhanced; classic single-mix when enhanced is off; **errors loud** when enhanced cannot run. YouTube / TikTok / custom: classic RTMP. **Dual Format mux is deferred** (Electron compositor prefs only today -- do not invent `filter_complex` here unless Electron ships it first).

**2d -- shell (~1 week).** Stdout status, env, CPack. Keep `mediaqueue-windows` / `MEDIAQUEUE_NSIS_DIR` / `media-queue-nsis`. Update [`desktop-signing.md`](desktop-signing.md) wording in place (Electron NSIS -> native NSIS); ask before any macOS CI upload. `mediapipe:dev` runs the native binary.

Single cutover PR: delete Electron `src/`, `ui/` (including dead [`ui/stream/legacy-ms-protocol.ts`](../mediapipe/ui/stream/legacy-ms-protocol.ts) if still present), Electron deps, obsolete Jest suites tied only to the Electron tree, and the `^ops/mediapipe` jest mapper if unused. Update README, [`local-media-helpers.mdx`](local-media-helpers.mdx), and the launch hint in [`mediamenu.ts`](../../zss/feature/mediapipe/mediamenu.ts) if needed.

**Exit:** host + join cafe tabs watch queued video/audio through the native binary (HUD/VHS match Electron screenshots in the PR); `#broadcast start` to Twitch enhanced yields dual AAC (synth+TV live, synth-only VOD) with v3 ingest; classic dests get single-mix; `#media stop` keeps session `#media` bind; idle RSS recorded in the PR (target well under 100 MB).

### Phase 3 -- projectM (~1.5 to 2 weeks)

libprojectM 4 C API in the existing GL context. Source `.milk` files for `MILKDROP_PRESET_NAMES` (not butterchurn JSON); vendor under `presets/` with licenses; compile-test each; drop failures and list them in the PR. Dynamic LGPL projectM next to the binary.

**Exit:** audio-only items rotate classic + Milkdrop; every vendored preset renders non-black within 30 frames on macOS and Windows.

## Estimates

| Phase | Weeks | Biggest risk |
|---|---|---|
| 1 -- core behind Electron | ~5 | Async subprocess orchestration; bit-exact peer id; BinaryPack parity; shipping D2 |
| 2a -- peer layer | 2-3 | libdatachannel / Chrome interop; no congestion control |
| 2b -- board TV | ~3 | Windowless GL (CGL / WGL); VHS + marquee fidelity |
| 2c -- broadcast + egress | 2-3 | Twitch v3 GPU/eligibility; dual-FLV sidecar; dual PCM timing |
| 2d -- shell + packaging | ~1 | SignPath slug continuity; signing docs |
| 3 -- projectM | 1.5-2 | projectM build on Windows; `.milk` sourcing |
| **Total** | **~13-16** | |

## Risks

- **CI time:** cold vcpkg builds of libav / libdatachannel / projectM. Prefer prebuilt LGPL shared ffmpeg dev packages via an in-place edit of [`fetch-binaries.ts`](../mediapipe/scripts/fetch-binaries.ts). Ask before adding cache workflow steps.
- **Twitch v3 / dual-FLV:** negotiate needs GPU capability fields; enhanced fails loud without a dual-AAC-capable ffmpeg 8+ sidecar on the machine (including CI smoke hosts).
- **Memory safety:** BinaryPack from any peer that knows the `mp_` id. Bound nesting depth, declared lengths vs remaining bytes, chunk totals, and open chunk sets (`PeerReassembler`); doctest cases for hostile input.
- **NanoVG** upstream is dormant -- pin a vcpkg version; API surface used is small.
- **Licensing:** in-process libav and projectM must be LGPL dynamic; GPL ffmpeg remains out-of-process.
