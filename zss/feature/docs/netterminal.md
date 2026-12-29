---
title: netterminal.ts
---

**Purpose**: Peer-to-peer network terminal using PeerJS. Host or join sessions; bridge messages between peers. Used for multiplayer terminal sharing.

## Dependencies

- `idb-keyval` — Peer ID persistence
- `peerjs` — Peer, DataConnection
- `zss/device/api` — MESSAGE, apierror, apilog, vmsearch, vmtopic
- `zss/device/forward` — createforward, shouldforward helpers
- `zss/device/register` — registerreadplayer
- `zss/device/session` — SOFTWARE
- `zss/device/doasync` — doasync
- `zss/mapping/guid` — createinfohash
- `zss/mapping/types` — MAYBE, ispresent

## Exports

| Function | Args | Description |
|----------|------|-------------|
| `readsubscribetopic` | — | Read current subscribed topic (peer ID) |
| `netterminalhost` | — | Host a new network terminal session; generates/loads peer ID |
| `netterminaljoin` | `topicpeerid` | Join existing session by peer ID |
| `netterminalhalt` | — | Disconnect and halt network terminal |
| `readnetworkpeerid` | — | Current PeerJS id when connected |

## Flow

- Peer ID stored in IndexedDB (`netid`)
- Host creates Peer, subscribes to topic; joins create DataConnection to host
- Signaling loss reconnects the same Peer id. Existing join, `#media`, board-TV, and broadcast DataConnections / MediaConnections stay up. Cafe does not `destroy()` the Peer on recoverable `network` / socket errors.
- Recoverable signaling errors and retries go to `debugingest`. The tape shows one `netterminal unreachable; still retrying` error if an outage lasts 30s, and `netterminal reconnected` only after that error was shown.
- PeerServer `LEAVE` for an `mp_` helper does not close cafe `#media`, board-TV, or `#broadcast` connections. A real hangup still arrives as DataConnection / MediaConnection close or ICE failed.
- `createforward` bridges messages between device and peer; filters by `shouldforwardservertoclient`, `shouldnotforwardonpeerserver`
- On `peer` `open`, if ZNS session is in IDB, [`znsautopublishpeer`](../url.ts) updates `https://{namespace}.at.zed.cafe/peer`
- The [session list](sessionlist.md) uses its own Peer (id = book token), separate from this multiplayer peer. `netterminalregisterrosterchangehandler` accepts multiple handlers; the session list uses it to refresh its player count.
