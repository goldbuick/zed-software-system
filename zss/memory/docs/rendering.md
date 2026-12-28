---
title: rendering.ts
---

**Purpose**: Convert memory state into the per-player gadget layer stack consumed by [`gadgetsynctick`](../../device/vm/gadgetsynctick.ts) (which then ships paint/patch to the main-thread `gadgetclient`). Sprite / dither / control / tile caches and the board-size array pool are **file-local** helpers inside `rendering.ts` (not public exports).

## Dependencies

- `maath/misc` — degToRad
- `zss/gadget/data/types` — LAYER, LAYER_TYPE, VIEWSCALE, layersreadmedia
- `zss/gadget/graphics/layerz` — normalizelayerzvariant
- `zss/mapping/*` — 2d, guid, types
- `zss/words/*` — types (COLOR, DIR, NAME, PT, COLLISION)
- `./boardaccess` — memoryreadelement
- `./boardcornerexits` — memorycornerexitboardids
- `./boardlighting` — memoryboardlightingapplyobject
- `./boards` — memoryinitboard, memoryreadboardbyaddress, memoryreadelementkind, memoryreadelementstat, memoryreadoverboard, memoryreadunderboard
- `./boardvisuals` — memoryupdateboardvisuals
- `./bookoperations` — memoryreadelementdisplay, memoryreadflags
- `./codepageoperations` — memoryreadcodepagedata, memoryreadcodepagename, memoryreadcodepagetype
- `./codepages` — memorypickcodepage

Board / element derived fields (`named`, `kinddata`, `drawdirtycells`, …) are read directly on the board/element objects.

## Key Exports

| Export | Description |
|--------|-------------|
| `memorycodepagetoprefix(codepage)` | Display prefix for a codepage |
| `memoryconverttogadgetcontrollayer(player, index, board)` | Per-player control layer (camera, focus, etc.) |
| `memoryconverttogadgetlayers(player, index, board, tickers, whichlayer, multi?)` | Convert a board to a stack of gadget layers for one viewport |
| `memoryreadgadgetlayers(mode, board)` | Builds the cached `MEMORY_GADGET_LAYERS` for `(board, graphics-mode)` consumed by `gadgetsynctick` |
| `memoryreadgraphics(player, board)` | Resolve the player's effective graphics mode (used to pick the cached layer set) |
| `memoryelementtodisplayprefix(element)` | Element → `$COLOR$ONCOLOR$char` |
| `memoryelementtologprefix(element)` | Element → log/chat prefix (logical name; not affected by `@displayname`) |
| `memoryelementtotickerprefix(element)` | Element → ticker strip prefix (`@displayname` on element or kind when set) |
| `MEMORY_GADGET_LAYERS` (type) | The shape consumed by [`gadgetsynctick`](../../device/vm/gadgetsynctick.ts) — board id, name, exits, over/under, layers, tickers |

## Ticker strip

`memoryappendboardtickers` sends the speaker `prefix` and the message `text` separately. When a line is wider than the board frame, [`tickerrows.ts`](zss/screens/screenui/tickerrows.ts) pins the prefix on the left and scrolls the message. If that would leave fewer than 12 message columns, the whole line scrolls together.

[`tickermarquee.ts`](zss/gadget/data/tickermarquee.ts) holds the shared timing. A board ticker pauses for 1s, scrolls at 12 columns per second, and holds the end for 1.5s. `memoryexpireboardtickers` keeps it at least 5s and longer when the message needs time to scroll through a 30-column reference area. Narrower frames scroll faster so the end is shown before expiry. Re-sending the same message while it is visible continues the scroll.

## Perf: layer store cache and dirty tile cells

Aug 2026 optimizations touching this module:

- **Layer flag read cache** — [`gadgetlayersflags.ts`](../gadgetlayersflags.ts) caches `memoryreadflags(book, createlayersid(board))` per board; see [render-gadget-optimizations.md](../../perf/docs/render-gadget-optimizations.md#optimization-1b--layer-store-read-cache-sim-worker).
- **Incremental layer rebuild** — `memoryconverttogadgetlayers` cache when `PERF_INCREMENTAL_LAYERS`, empty `drawallowids`, **and** empty `drawdirtycells`; see `memoryincrementallayerscachestable` in [`rendering.ts`](../rendering.ts).
- **Tile dirty cells** — `memoryattachdrawdirtycellstotiles` copies `board.drawdirtycells` (from [`boarddrawdirty.ts`](../boarddrawdirty.ts)) onto `LAYER_TILES.dirtycells` for main-thread `PERF_TILE_SUBIMAGE` uploads.

Full intent, trace evidence, and debugging: [`zss/perf/docs/render-gadget-optimizations.md`](../../perf/docs/render-gadget-optimizations.md).

