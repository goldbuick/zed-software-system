---
title: Local native mediapipe helper
---

**Purpose:** Ship cafe's **mediapipe** companion as a local **headless native** binary (C++, queue playback + RTMP egress on one PeerJS peer). Cafe stays a website; the helper ships as a local binary on GitHub Releases.

**Status:** Single app under [`ops/mediapipe/`](../mediapipe/README.md). Cafe feature under [`zss/feature/mediapipe/`](../../zss/feature/mediapipe/). Standalone `ops/media-queue` (`mq_`) and `ops/media-stream` (`ms_`) were hard-dropped.

## Product shape

| Surface | Job |
|---------|-----|
| **Mediapipe** (native) | yt-dlp + queue playback; board TV `MediaConnection`; Twitch eRTMP v3 + YouTube/TikTok/custom RTMP; live/VOD audio buses |
| **Cafe `#media`** | Bind / companion menu; cookies / unused cache clear; TV / queue / dest / live status |
| **Cafe `#watch`** | Queue list / URL submit (needs `#media` + board TV on) |
| **Cafe `#broadcast`** | Single-path dest/encode/start (needs `#media` for RTMP); WHIP/IVS in-tab alternate |

```mermaid
flowchart TB
  subgraph cafe [zed.cafe]
    Media["#media mp_id"]
    TvOn["#media attach board TV"]
    Watch["#watch list / url"]
    Bcast["#broadcast mediapipe path"]
    Cap[canvas captureStream]
    TV[board TV sink]
  end
  subgraph app [native mediapipe]
    Peer[single Peer mp_]
    Queue[queue playback]
    Egress[ffmpeg RTMP / eRTMP]
  end
  Media -->|one DataConnection| Peer
  TvOn -->|board helper + TV| Peer
  Watch -->|queue RPCs| Peer
  Bcast -->|stream RPCs| Peer
  TV -->|"purpose boardtv"| Peer
  Cap -->|"purpose broadcast"| Peer
  Peer --> Queue
  Peer --> Egress
```

## Operator flow

1. Launch mediapipe (`yarn task run mediapipe:dev`) -- helper is always headless; it echoes and clipboard-copies `#media <mp_id>`.
2. Paste/run that in cafe `#cli`.
3. Optional: `#media cookies firefox` (or chrome/safari/off) if YouTube needs browser cookies; `#media clearcache` to delete unused downloads while the current item keeps playing.
4. `#media` -- **Turn tv on** (or `#media attach`) for the current board.
5. `#watch` / `#watch <url>` -- list / submit.
6. `#media skip|…` -- admin; `#media stop` -- turn TV off (session `#media` stays).
7. `#media viz` -- while audio-only is playing, pick a new random board-TV visualizer preset.
8. `#broadcast twitch <key>` (or youtube/tiktok/custom) -- one active dest; setting another replaces it. Then `enhanced` / `start`.

Gate copy (ASCII tape):

- Missing `#media`: `use #media <peerid> first to bind mediapipe`
- Missing board TV: `turn tv on from #media first`

## Walkthrough: Altstream (custom RTMP)

Altstream is RTMP-only (no WHIP). Use mediapipe **custom** destination.

1. Start mediapipe — clipboard `#media <mp_id>`; run in cafe.
2. From Altstream Stream Settings: RTMP server URL + stream key.
3. `#broadcast custom <rtmp-url> <streamkey>` (key never printed to tape). While capture is live, CLI and scrolls mask the key.
4. `#broadcast start` → cafe pushes capture; helper waits for the first decoded frame, then classic RTMP to Altstream.
5. `#broadcast stop` when done; tape reports stopped only after helper status.

## Walkthrough: Twitch eRTMP (Enhanced)

1. Start mediapipe — `#media <mp_id>` in cafe.
2. `#broadcast twitch <streamkey>`
3. `#broadcast enhanced on` (negotiates Twitch `api/v3/GetClientConfiguration` for eRTMP + VOD audio).
4. Optional encode prefs (defaults **3500 kbps** / **60 fps**): `#broadcast bitrate 3500`, `#broadcast fps 60`. RTMP encode is fixed **1280x720** (cafe capture letterboxed into that box). Stop the stream before changing bitrate/fps.
5. `#broadcast start` → cafe pushes capture, helper waits for the first decoded frame, then ffmpeg gets cafe canvas video + real PCM (not silence). Twitch with `enhanced on` and a dual-FLV-capable ffmpeg muxes **live** (synth+board-TV) and **VOD** (synth only). If enhanced cannot run (probe or eRTMP fail), start errors and asks to turn enhanced off for classic single-mix. Frame loop matches encode fps. Only one enabled dest is started. Tape and helper stdout report `starting` until helper status is live.
6. `#broadcast stop` waits for helper `stopped` before teardown. If capture stays down for 3000 ms while live, helper stops egress with `capture lost`.

Do not confuse with `#broadcast whip twitch` (in-tab WHIP, no mediapipe). Setting a new mediapipe dest disables any previously enabled dest (single path).

## Compatibility matrix

| Feature combo | mediapipe v1 |
|---------------|--------------|
| Twitch + Enhanced (eRTMP) | Supported — `#broadcast twitch` + `enhanced on` |
| Dual Format (H + 9:16 V) | **Deferred** — not in ffmpeg argv; `#broadcast dualformat` / `#broadcast crop` error until mux exists |
| Multi-destination RTMP | **Not supported** — one enabled dest only |
| Twitch Enhanced + Dual Format together | **Phase 2** — unsupported |
| Board-TV out of VOD | Twitch **enhanced** dual AAC only (live=synth+TV, VOD=synth). Classic single-track includes board-TV |
| Enhanced + board-TV demux (no Dual Format) | Supported — real PCM live/VOD buses (no `anullsrc` on go-live) |

`#broadcast` menu shows enhanced H-only and board-TV live vs VOD notes. Dual Format controls stay hidden until mux ships.

While `#broadcast` capture is live (in-tab WHIP/IVS or mediapipe canvas capture), cafe masks credentials on the CLI and scrolls: dest/WHIP/IVS secrets, `#chat` tokens and app passwords, and `mp_` ids. Public config such as channel names, RTMP URLs, fps, and bitrate stays visible. CLI history keeps `#broadcast` lines; recalled secrets paint through the same live mask.

If cafe or mediapipe loses the PeerServer signaling socket, each side reconnects the same Peer id. Live `#media`, board-TV, and `#broadcast` DataConnections and MediaConnections stay up; helper egress keeps publishing. PeerServer `LEAVE` / `EXPIRE` does not hang up those sessions on either side. Cafe skips PeerJS `LEAVE` cleanup for `mp_` peers.

## Build / dev

```bash
yarn task run mediapipe:build:desktop
yarn task run mediapipe:dev
```

Always headless (no window; status on stdout). One instance per `--userdata` dir. Optional boot cookies via `MQ_COOKIES_BROWSER`; peer id file via `MP_PEER_ID_FILE`.

`mediapipe:build` vendors yt-dlp, deno, and static ffmpeg 8+ (darwin-arm64: Martin Riedl; darwin-x64: evermeet; win: BtbN). No Homebrew; no `ffmpeg.version` stamp -- readiness is binary major. Override with `MP_FFMPEG`.

Packages land under `ops/mediapipe/dist/` (CPack: NSIS on Windows, ZIP on macOS).

## Related

- Mediapipe app: [`ops/mediapipe/`](../mediapipe/README.md)
- Native C++ port notes: [`design-mediapipe-cpp-port.md`](design-mediapipe-cpp-port.md)
- Protocol: [`zss/feature/mediapipe/protocol.ts`](../../zss/feature/mediapipe/protocol.ts)
- PeerJS baseline: [`zss/feature/docs/netterminal.md`](../../zss/feature/docs/netterminal.md)
- Windows signing: [`desktop-signing.md`](desktop-signing.md)
