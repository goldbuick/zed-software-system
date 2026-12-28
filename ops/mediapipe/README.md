# Zed Cafe Mediapipe

Local **headless native** helper for zed.cafe: **media queue** (yt-dlp + board-TV fan-out) and **RTMP egress** (Twitch enhanced / custom destinations) on one `mp_` PeerJS peer. No window -- configure via cafe `#cli`. Sources live in [`native/`](native/) (C++20, CMake + vcpkg).

Design context: [`ops/docs/local-media-helpers.mdx`](../docs/local-media-helpers.mdx), port notes: [`design-mediapipe-cpp-port.md`](../docs/design-mediapipe-cpp-port.md).

## Product contract

| Plane | Transport |
|-------|-----------|
| Control | PeerJS `DataConnection`, protocol `mediapipe/v1` |
| Queue media | PeerJS `MediaConnection` (`purpose: boardtv`) |
| Live broadcast capture | PeerJS `MediaConnection` from cafe (`purpose: broadcast`) |
| Signaling | `terminal.zed.cafe` |

Cafe CLI:

1. `#media <mp_peerid>` -- bind session; bare `#media` opens companion + TV menu
2. `#media cookies [off|chrome|safari|firefox]` / `#media clearcache` -- yt-dlp cookies + unused download cache (current item keeps playing)
3. `#media attach` -- turn board TV on; `#media stop` turns it off
4. `#media viz` -- randomize audio-only visualizer preset (while audio-only is playing)
5. `#watch` / `#watch <url>` -- list / submit
6. `#broadcast twitch|custom|...` then `#broadcast bitrate|fps` (defaults 3500k / 60; size from cafe capture) then `#broadcast start` -- one active dest (setting another replaces it)

## Build

Needs CMake 3.21+, Ninja (macOS / Linux) or Visual Studio 2022 (Windows), and `VCPKG_ROOT` pointing at a bootstrapped vcpkg checkout.

```bash
yarn task run mediapipe:build   # fetch vendor/ sidecars (yt-dlp, ffmpeg, ffprobe, deno) + build
yarn task run mediapipe:dev     # build + run against ops/mediapipe/vendor
yarn task run mediapipe:test    # core build + ctest goldens
yarn task run mediapipe:build:desktop   # ZIP (macOS) / NSIS (Windows) under ops/mediapipe/dist/
yarn task run ops:deploy:docker:mediapipe:build   # Linux image mediapipe:local (Mesa llvmpipe)
```

Remote always-on peer (Linux Docker host, host networking for STUN/WebRTC):

```bash
docker run --rm --network host -v mediapipe-data:/data mediapipe:local
# then from a cafe tab elsewhere: #media <contents of /data/peerid>
```

Presets: `default` (core + tests, no media), `peer` (macOS / Linux media binary in `native/build-peer/`), `windows` (MSVC media binary). Overlay triplets in `native/triplets/` keep deps static except LGPL libav / projectM, which ship as shared libraries beside the binary.

Packaged layout (also the `--resources` default, the executable dir):

```text
mediapipe[.exe]
libav* + libprojectM shared libraries (LGPL)
bin/{yt-dlp,ffmpeg,ffprobe,deno}
fonts/IBMEGA8x14.ttf + Noto Sans / JP / SC / KR fallbacks
presets/*.milk, presets/textures/*.jpg
```

`presets/` is copied from `native/presets/`; its README lists sources, licenses, and presets dropped by the doctest gate.

## Flags and env

| Flag / env | Purpose |
|-----|---------|
| `--userdata` | Store dir (default: per-OS app data `Zed Cafe Mediapipe`); one running instance per dir |
| `--resources` | Root holding `bin/` sidecars (default: executable dir; dev also checks `vendor/<os>-<arch>/`) |
| `--cache` | Download cache (default: per-OS cache + `/mediapipe`) |
| `--font` | VHS / HUD font (default: `<resources>/fonts/IBMEGA8x14.ttf`). Unicode glyphs missing from that face come from Noto fallbacks in the same `fonts/` dir. |
| `--presets` | Milkdrop `.milk` dir for audio-only visualizers (default: `<resources>/presets`; missing or empty fails at startup) |
| `MP_PEER_ID` | Force PeerJS id (`mp_` prefix applied if missing) |
| `MP_PEER_ID_FILE` | Write advertised peer id when signaling opens |
| `MP_NETID_FILE` | Sticky seed file (default: userdata `mp-netid`) |
| `MQ_COOKIES_BROWSER` | Boot cookies browser (`chrome` / `safari` / `firefox` / empty off); cafe `#media cookies` overrides after bind |
| `MP_DESTINATIONS_FILE` | RTMP destination store (default: userdata `destinations.json`) |
| `MP_FFMPEG` | Egress ffmpeg override |
| `MP_TRACE` | `1` = JSON trace lines on stderr |

Status lines print to stdout. On peer open it prints and copies `#media <peerid>` to the clipboard.

## Compatibility

`#broadcast` menu shows state-aware notes (enhanced H-only, board-TV live vs VOD). Dual Format mux is deferred; cafe hides those controls until it ships. Go-live waits for the first decoded capture frame. Capture loss for 3000 ms stops egress. Stream status prints to helper stdout. Signaling reconnect keeps live data and media calls; PeerServer `LEAVE` / `EXPIRE` does not hang them up.

- RTMP audio: live bus (synth+board-TV) PCM into ffmpeg; Twitch enhanced adds VOD AAC (synth only) when dual-FLV probe + v3 eRTMP succeed
- Enhanced negotiates `ingest.twitch.tv/api/v3/GetClientConfiguration` (minted auth + `clientConfigId`); unavailable (probe or ingest fail): start errors loud -- turn enhanced off for classic single-mix
- Dual Format mux: deferred; `#broadcast dualformat` / `#broadcast crop` are unavailable
- Enhanced + Dual Format on Twitch: unsupported

Egress ffmpeg is static **8+** (gate on `ffmpeg -version` major; dual-AAC FLV). Darwin arm64 from [Martin Riedl](https://ffmpeg.martin-riedl.de/) release zips; darwin x64 from evermeet; Windows from BtbN. Extract-only into `vendor/` -- no Homebrew.

## RPC

`--rpc` serves JSON lines on stdin/stdout (`{"id","method","args"}` -> `{"id","ok","result"|"error"}`): `resolve_mp_peer_id`, `read/write_destinations`, `read/write_media_queue`, `read/write_settings` (cookies browser), `build_rtmp_args`, `parse_twitch_v3`, `pick_twitch_url`. Goldens in `native/tests/fixtures/goldens.json` are frozen parity outputs from the removed TypeScript helper.

```bash
echo '{"id":1,"method":"resolve_mp_peer_id"}' | ops/mediapipe/native/build/mediapipe --rpc
```
