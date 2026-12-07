# mediapipe (cafe)

Session bind + stream RPCs for the Electron mediapipe companion (`mp_`, protocol `mediapipe/v1`).

| Module | Role |
|--------|------|
| [`protocol.ts`](../protocol.ts) | Message types, `mp_` prefix, call purposes, compat blurb |
| [`session.ts`](../session.ts) | Host MAIN bound peer + streaming flags |
| [`host.ts`](../host.ts) | DataConnection, capture push, stream dest/encode/golive |

Board TV queue UX still lives under [`zss/feature/mediaqueue/`](../../mediaqueue/) but control plane RPCs go through the shared mediapipe DataConnection after `#media` bind.

See [`ops/docs/local-media-helpers.mdx`](../../../../ops/docs/local-media-helpers.mdx).
