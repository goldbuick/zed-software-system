---
title: textformat.ts
---

**Purpose**: Tokenizes and renders formatted text with colors, `$name` flags, `$CENTER`, `$META`, and numeric char codes. Used for chat, ticker, hyperlinks, and any text display that supports inline formatting.

`$name` and `${name}` placeholders in scroll text and double-quoted template strings are expanded at compile time to `api.print(api.get('name'), 'name')`. Use `${name}` when a literal suffix must follow with no space (`${color}key` → `bluekey`). Display naming for COLOR / DIR / KIND / GROUP / COLLISION / CATEGORY lives in [`printvalue.ts`](../printvalue.ts) (`formatprintvalue`).

## Dependencies

- `chevrotain` — Lexer, createToken, createTokenInstance
- `zss/config` — LANG_DEV
- `zss/mapping/array` — range
- `zss/mapping/types` — MAYBE, ispresent
- `zss/words/color` — colorconsts, colortofg, colortobg
- `zss/words/types` — COLOR
- `./system` — metakey

## Exports

| Export | Description |
|--------|-------------|
| `tokenize(text, noWhitespace?)` | Tokenizes text; returns lex result |
| `hascenter(text)` | Returns text without $CENTER or undefined |
| `hasticker(text)` | Returns trimmed text without $TICKER or undefined |
| `hastoast(text)` | Returns trimmed text without $TOAST or undefined |
| `hasbonk(text)` | Boolean test for $BONK directive |
| `stripbonk(text)` | Returns trimmed text with $BONK removed |
| `haszap(text)` | Boolean test for $ZAP directive |
| `stripzap(text)` | Returns trimmed text with $ZAP removed |
| `hasfadeout(text)` | Boolean test for $FADEOUT directive (dither to black and stay) |
| `stripfadeout(text)` | Returns trimmed text with $FADEOUT removed |
| `hasfadein(text)` | Boolean test for $FADEIN directive (dither from black to clear) |
| `stripfadein(text)` | Returns trimmed text with $FADEIN removed |
| `haswipeout(text)` | Boolean test for $WIPEOUT directive |
| `stripwipeout(text)` | Returns trimmed text with $WIPEOUT removed |
| `haswipein(text)` | Boolean test for $WIPEIN directive |
| `stripwipein(text)` | Returns trimmed text with $WIPEIN removed |
| `hasirisout(text)` | Boolean test for $IRISOUT directive |
| `stripirisout(text)` | Returns trimmed text with $IRISOUT removed |
| `hasirisin(text)` | Boolean test for $IRISIN directive |
| `stripirisin(text)` | Returns trimmed text with $IRISIN removed |
| `hasshake(text)` | Boolean test for $SHAKE directive |
| `stripshake(text)` | Returns trimmed text with $SHAKE removed |
| `hasflash(text)` | Boolean test for $FLASH directive |
| `stripflash(text)` | Returns trimmed text with $FLASH removed |
| `hasrumble(text)` | Boolean test for $RUMBLE directive |
| `striprumble(text)` | Returns trimmed text with $RUMBLE removed |
| `createwritetextcontext` | Creates WRITE_TEXT_CONTEXT |
| `tokenizeandwritetextformat(text, context, shouldreset)` | Tokenize + render |
| `tokenizeandstriptextformat(text)` | Strip formatting; return plain text |
| `tokenizeandmeasuretextformat(text, width, height)` | Measure-only render |
| `applystrtoindex` | Write string to context at index |
| `applycolortoindexes` | Set color/bg for range |
| `applybgtoindexes` | Set bg for range |
| `clippedapplycolortoindexes` | Apply color with clipping |
| `clippedapplybgtoindexes` | Apply bg with clipping |
| `writeplaintext` | Write unformatted text |
| `textformatedges` | Set active top/left/right/bottom edges |
| `textformatreadedges` | Read region from reset |
| `applywritetextcontext` | Copy cursor/active from source to dest |
| `writetextreset` | Reset active to reset |

## Tokens

| Token | Pattern | Description |
|-------|---------|-------------|
| Whitespace | ` +` | Spaces |
| Newline | `\n` \| `\r\n?` | Line break |
| StringLiteral | `[^ $;\r\n]+` | Plain text |
| StringLiteralDouble | `"..."` | Quoted string |
| MaybeFlag | `$name` | Variable interpolation |
| BraceFlag | `${name}` | Brace-delimited flag (literal suffix OK: `${color}key`) |
| Center | `$CENTER` | Centering marker |
| Ticker | `$TICKER` | Ticker marker |
| Toast | `$TOAST` | Toast marker |
| Bonk | `$BONK` | Screen shake (gadget client) |
| Zap | `$ZAP` | Glitch pulse (gadget client) |
| Fadeout | `$FADEOUT` | Bayer dither to black and stay (gadget client) |
| Fadein | `$FADEIN` | Bayer dither from black to clear (gadget client) |
| Wipeout | `$WIPEOUT` | Left-to-right wipe to black and stay (gadget client) |
| Wipein | `$WIPEIN` | Wipe from black to clear (gadget client) |
| Irisout | `$IRISOUT` | Iris close to black and stay (gadget client) |
| Irisin | `$IRISIN` | Iris open from black to clear (gadget client) |
| Shake | `$SHAKE` | Short screen shake (gadget client) |
| Flash | `$FLASH` | Brief white flash (gadget client) |
| Rumble | `$RUMBLE` | Toggle continuous rumble (gadget client) |
| MetaKey | `$META` | Platform meta key (cmd/ctrl) |
| NumberLiteral | `$-?(\d*\.)?\d+…` | Char code (e.g. `$123`) |
| EscapedDollar | `$$` | Literal $ |
| HyperLinkText | `;[^;\r\n]*` | Hyperlink payload |
| `$black`, `$onblack`, etc. | Color names | Inline color |

`$FADEIN` / `$WIPEIN` / `$IRISIN` and `$FADEOUT` / `$WIPEOUT` / `$IRISOUT` share one cover. Any out can hold black, and any in can reveal from that hold.

## WRITE_TEXT_CONTEXT / WRITE_PEN_CONTEXT

**WRITE_PEN_CONTEXT**: color, bg, topedge, leftedge, rightedge, bottomedge (all optional except color/bg).

**WRITE_TEXT_CONTEXT**: cursor (x, y), region (width, height), active/reset pen (WRITE_PEN_CONTEXT), output arrays (char, color, bg), plus disablewrap, measureonly, measuredwidth, writefullwidth, **`padlineright`**, **`panelcarry`**, optional **`panelcarrycolor`** / **`panelcarrybg`**, iseven, changed(). Supports measure-only mode and writefullwidth for line filling.

**`padlineright`** (default `false`): When `true`, each newline pads the row to **`width - 1`** with the **active** pen (text wrap still uses **`active.rightedge`**). The last line is padded the same way. When set, **`writefullwidth`** also fills to **`width - 1`** (still **`writetextreset`** colors for that tail). **`PanelComponent`** does not enable this (chrome backplates own empty area).

When **`panelcarry`** is `true`, **`tokenizeandwritetextformat`** applies **`panelcarrycolor`** / **`panelcarrybg`** to the active pen before rendering (if defined), then stores **`active.color`** / **`active.bg`** after **`writetextformat`** (before **`writetextreset`** when `shouldreset` is true). Use **`$onclear`** or explicit colors to break the chain. **`PanelComponent`** does not enable carry.
