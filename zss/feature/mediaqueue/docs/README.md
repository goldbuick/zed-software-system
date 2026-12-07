# mediaqueue (board TV / queue UX)

Cafe-side board TV sink, queue menus, and snapshot projection. Control-plane RPCs go through the shared **mediapipe** DataConnection after `#media <mp_peerid>` bind.

| Command | Role |
|---------|------|
| `#media` / `#media <mp_id>` | Companion menu / bind (see [`zss/feature/mediapipe/`](../../mediapipe/)) |
| `#media cookies […]` / `#media clear` | Helper yt-dlp cookies + download cache |
| `#queue` | Admin: attach board TV to bound mediapipe peer |
| `#queue stop` | Unattach board TV (session `#media` stays) |
| `#queue skip\|clear\|limit\|approve\|reject` | Admin against board queue |
| `#watch` / `#watch <url>` | Queue list / submit (needs `#media` + board `#queue`) |
| `#watch playlist` | Clipboard playlist copy |

Gate copy:

- `use #media <peerid> first to bind mediapipe`
- `use #queue first to bind the board TV`

App + walkthroughs: [`ops/docs/local-media-helpers.mdx`](../../../../ops/docs/local-media-helpers.mdx).
