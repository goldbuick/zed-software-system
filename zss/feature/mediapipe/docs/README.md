# mediapipe (cafe)

Cafe-side companion bind, board TV queue UX, and stream RPCs for the native mediapipe helper (`mp_`, protocol `mediapipe/v1`).

| Module | Role |
|--------|------|
| [`protocol.ts`](../protocol.ts) | Mediapipe message types, `mp_` prefix, call purposes |
| [`queueprotocol.ts`](../queueprotocol.ts) | Board TV / queue control-plane message types |
| [`session.ts`](../session.ts) | Host MAIN bound peer + streaming flags |
| [`host.ts`](../host.ts) | DataConnection, capture push (WHIP-parity hidden `advance` + `requestFrame`), stream dest/encode/golive |
| [`queue.ts`](../queue.ts) / [`panel.ts`](../panel.ts) / [`watchmenu.ts`](../watchmenu.ts) / [`mediamenu.ts`](../mediamenu.ts) | Board TV queue state and terminal menus |
| [`broadcastmenu.ts`](../broadcastmenu.ts) | `#broadcast` terminal menu |

## Commands

| Command | Role |
|---------|------|
| `#media` / `#media <mp_id>` | Companion + TV/queue/dest/live status / bind |
| `#media cookies […]` / `#media clearcache` | Helper yt-dlp cookies + unused download cache |
| `#media attach` | Turn board TV on (bound mediapipe peer) |
| `#media stop` | Turn board TV off (session `#media` stays) |
| `#media skip\|clear\|limit\|approve\|reject` | Admin against board queue |
| `#watch` / `#watch <url>` | Queue list / submit (needs `#media` + TV on) |
| `#watch playlist` | Clipboard playlist copy |
| `#broadcast …` | Go live (in-tab WHIP or mediapipe RTMP companion) |

Gate copy:

- `use #media <peerid> first to bind mediapipe`
- `turn tv on from #media first`

## Legacy

Standalone `ms_` media-stream companion was hard-dropped; use mediapipe (`mp_`).

App + walkthroughs: [`ops/docs/local-media-helpers.mdx`](../../../../ops/docs/local-media-helpers.mdx). App: [`ops/mediapipe/`](../../../../ops/mediapipe/README.md).
