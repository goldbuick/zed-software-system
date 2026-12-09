# Zed Cafe Mediapipe

Local **headless Electron** helper for zed.cafe: **media queue** (yt-dlp + board-TV fan-out) and **RTMP egress** (Twitch enhanced / custom destinations) on one `mp_` PeerJS peer. No operator window -- configure via cafe `#cli`.

Design context: [`ops/docs/local-media-helpers.mdx`](../docs/local-media-helpers.mdx)

## Product contract

| Plane | Transport |
|-------|-----------|
| Control | PeerJS `DataConnection`, protocol `mediapipe/v1` |
| Queue media | PeerJS `MediaConnection` (`purpose: boardtv`) |
| Live broadcast capture | PeerJS `MediaConnection` from cafe (`purpose: broadcast`) |
| Signaling | `terminal.zed.cafe` |

Cafe CLI:

1. `#media <mp_peerid>` -- bind session; bare `#media` opens companion + TV menu
2. `#media cookies [off|chrome|safari|firefox]` / `#media clearcache` -- yt-dlp cookies + download cache
3. `#media attach` -- turn board TV on; `#media stop` turns it off
4. `#media viz` -- randomize audio-only visualizer preset (while audio-only is playing)
5. `#watch` / `#watch <url>` -- list / submit
6. `#broadcast twitch|custom|…` then `#broadcast bitrate|fps` (defaults 3500k / 30; size from cafe capture) then `#broadcast start` -- one active dest (setting another replaces it)

## Build

```bash
yarn task run mediapipe:dev
# or
cd ops/mediapipe && yarn start
```

Packaged builds: `yarn task run mediapipe:build:desktop` (outputs under `ops/mediapipe/dist/`).

## Env

| Env | Purpose |
|-----|---------|
| `MP_PEER_ID` | Force PeerJS id (`mp_` prefix applied if missing) |
| `MP_PEER_ID_FILE` | Write advertised peer id when signaling opens |
| `MP_NETID_FILE` | Sticky seed file (default: userData `mp-netid`) |
| `MQ_COOKIES_BROWSER` | Boot cookies browser (`chrome` / `safari` / `firefox` / empty off); cafe `#media cookies` overrides after bind |
| `MP_DESTINATIONS_FILE` | RTMP destination store (default: userData `destinations.json`) |

The helper always runs with a hidden `BrowserWindow` (`backgroundThrottling: false`). On peer open it logs and copies `#media <peerid>` to the clipboard.

## Compatibility

`#broadcast` menu shows state-aware notes (enhanced H-only, dualformat+enhanced unsupported, board-TV live vs VOD).

- RTMP audio: live bus (synth+board-TV) PCM into ffmpeg; Twitch enhanced adds VOD AAC (synth only) when dual-FLV probe + v3 eRTMP succeed
- Enhanced negotiates `ingest.twitch.tv/api/v3/GetClientConfiguration` (minted auth + `clientConfigId`); unavailable (probe or ingest fail): start errors loud -- turn enhanced off for classic single-mix
- Enhanced + Dual Format on Twitch: phase 2 (unsupported)

Vendor ffmpeg is static **8+** (gate on `ffmpeg -version` major; no stamp sidecar; dual-AAC FLV). Darwin arm64 from [Martin Riedl](https://ffmpeg.martin-riedl.de/) release zips; darwin x64 from evermeet; Windows from BtbN. Extract-only into `vendor/` -- no Homebrew. Override with `MP_FFMPEG`.

## Native port

Proposed C++ headless binary (same `mp_` wire contract): [`design-mediapipe-cpp-port.md`](../docs/design-mediapipe-cpp-port.md). Parity baseline is this Electron app (eRTMP v3, dual live+VOD AAC, fixed 1280x720 RGBA egress, fail-loud enhanced) -- not older spike assumptions.

Phase 1 core lives in [`native/`](native/) (CMake + vcpkg manifest; needs CMake 3.21+, Ninja, `pkg-config`, and `VCPKG_ROOT`):

```bash
cd ops/mediapipe/native
cmake --preset default && cmake --build --preset default
ctest --preset default            # also run by yarn task run mediapipe:test when build/ exists
echo '{"id":1,"method":"resolve_mp_peer_id"}' | ./build/mediapipe --rpc
```

`--rpc` serves JSON lines on stdin/stdout (`{"id","method","args"}` -> `{"id","ok","result"|"error"}`): `resolve_mp_peer_id`, `read/write_destinations`, `read/write_media_queue`, `read/write_settings` (cookies browser), `build_rtmp_args`, `parse_twitch_v3`, `pick_twitch_url`. Same userData dir and env overrides as Electron (`MP_NETID_FILE`, `MP_DESTINATIONS_FILE`, `MQ_QUEUE_FILE`, `MP_SETTINGS_FILE`, `MP_PEER_ID`). Goldens in `native/tests/fixtures/goldens.json` are generated from the TS sources; regenerate them when `peerid.ts`, `rtmpargs.ts`, `ertmp.ts`, `destinations.ts`, or `queue.ts` change.
