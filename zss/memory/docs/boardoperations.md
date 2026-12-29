---
title: boardoperations.ts (and friends)
---

> The original `boardoperations.ts` was split into smaller modules and then removed. This page is a per-area cross-reference — there is no remaining `boardoperations.ts` facade.

Everything that used to live under that name is now in:

| Area | Module |
|------|--------|
| Per-element / per-point reads | [`boardaccess.ts`](../boardaccess.ts) — `READ_LAYER`, `memoryboardelementindex`, `memoryreadelement(board, query, layer)`, `memorylistelement` (layer / color / kind / name / group / ids / pts), `memorypicknearest`, `memoryfindboardplayer`, `memoryreadplayersonboard`, `memoryreadidorindex` |
| Element kind / stat / push checks / write-from-kind | [`boards.ts`](../boards.ts) — `memoryreadelementkind`, `memoryreadelementstat`, `memorycheckelementpushable`, `memorywriteelementfromkind`, `memorywritebullet` |
| Board lookup / over / under / evaldir / init | [`boards.ts`](../boards.ts) — `memoryreadboardbyaddress`, `memoryreadoverboard`, `memoryreadunderboard`, `memoryreadboardbyevaldir`, `memoryinitboard` |
| Direction evaluation (BY / AT / FLOW / SEEK / RND / AWAY / TOWARD / WITHIN / AWAYBY / ELEMENTS) | [`boarddirection.ts`](../boarddirection.ts) — `memoryevaldir` |
| Board / object create, delete, import / export | [`boardlifecycle.ts`](../boardlifecycle.ts) — `memorycreateboard`, `memorycreateboardobject`, `memorycreateboardobjectfromkind`, `memorydeleteboardobject`, `memorysafedeleteelement`, `memorywriteterrain`, `memorywriteterrainfromkind`, `memoryreadgroup`, `memoryelementisingroup`, `memoryelementmatchesstrgroup`, `memoryelementmatchesstrgrouponboard`, `memoryexportboard`, `memoryimportboard` |
| Terrain kind-default strip on export | [`boardterrainmap.ts`](../boardterrainmap.ts) — see [boardterrainmap.md](boardterrainmap.md); book / memoryfs / `#pageexport` strip; rollback snapshots stay verbatim |
| Board run list (tick) | [`runtime.ts`](../runtime.ts) — `memorytickmain` queues objects then ticks them via `memorytickobject` with a walk `statindex` (RoZZT `Stats[]`: create appends, delete shifts; bullets are not forced first). Object cycle phase is `currenttick % cycle === statindex % cycle`. `currenttick` is saved with the board; a board with no saved counter still starts at a random value from 0 to 99. Draw queue helpers live in [`boarddrawtickqueue.ts`](../boarddrawtickqueue.ts); `:drawdisplay` label checks live in [`codehaslabel.ts`](../codehaslabel.ts). |
| Visuals (over/under/charset/palette caches) | [`boardvisuals.ts`](../boardvisuals.ts) — `memoryupdateboardvisuals` |
| Element kinddata field copy | [`boardelement.ts`](../boardelement.ts) — `memorycopyelementkinddata` |
| Board lookup tables (named indices) | [`boardlookup.ts`](../boardlookup.ts) |
| Movement (push, collision) | [`boardblocked.ts`](../boardblocked.ts) — `memorycheckblockedboardobject`, `memorycheckmoveboardobject`; [`boardmovement.ts`](../boardmovement.ts) — `memorymoveboardobject`, `memorymoveobject`, `memorycleanupboard` |
| Edge / corner-exit detection | [`boardtransitions.ts`](../boardtransitions.ts), [`boardcornerexits.ts`](../boardcornerexits.ts) |
| Lighting | [`boardlighting.ts`](../boardlighting.ts), [`lightinggeometry.ts`](../lightinggeometry.ts) |

For per-function detail see [`../EXPORTED_FUNCTIONS.md`](../EXPORTED_FUNCTIONS.md).
