# Colored syntax highlighting (editor)

This document describes how the editor applies colored syntax highlighting to ZSS source code. The CLI input line uses the same painter.

## Overview

Highlighting is **token-driven** and **index-based**: we first write plain text into a character buffer, then overwrite foreground and background color per character index using token boundaries and semantic rules. The pipeline is **lex → fold tokens by line → write line text → apply colors per token**.

## Pipeline

1. **Lex and parse**  
   Full editor text is tokenized and parsed via `compileastforeditor()` (`zss/feature/lang/ast.ts`). The result includes a flat `tokens` array (Chevrotain) with `tokenTypeIdx`, `startLine`, `startColumn`, `endColumn`, and `image`. Parser errors still keep tokens so highlighting can run. The CLI input line uses `tokenizeline()` (`zss/screens/terminal/terminalinputhelpers.ts`), which lexes one line and marks the first `@` stat with `payload`.

2. **Fold tokens into rows**  
   In `component.tsx`, tokens are assigned to logical lines by `startLine`. Each `EDITOR_CODE_ROW` gets a `tokens` array. Stat tokens get a `payload` indicating whether they are the first stat in the buffer (for formatting).

3. **Render each line**  
   `EditorRows` renders one line at a time:
   - Writes the line's plain text (including line number) with `writeplaintext()`, which fills `context.char[]` and initializes `context.color[]` / `context.bg[]` for that span.
   - Applies line-number colors with `clippedapplycolortoindexes`.
   - Calls `applycodetokencolors()` (`zss/screens/tape/colors.ts`) for the row tokens.

4. **Apply token colors**  
   For each token we:
   - Map **token type → color** with `ZSS_COLOR_MAP` (see `colors.ts`).
   - Optionally refine by **semantics** (stat subtype, word-map lookup, play/bgplay music colors, `$` directive overlay).
   - Convert token `startColumn`/`endColumn` from code units to grapheme cells and call `clippedapplycolortoindexes(rowindex, startx, leftclip, rightclip, p1, p2, color, bg, context)` so only visible columns are updated.

The write context (`WRITE_TEXT_CONTEXT` in `zss/words/textformat`) has parallel arrays `char[]`, `color[]`, and `bg[]` indexed by character position. Colors are numeric (`COLOR` enum). Clipping keeps updates within the visible edges.

## Token type → color

- **`ZSS_COLOR_MAP`** in `colors.ts` maps lexer **token type index** to a display color.
- If the map returns a color, that token type is highlighted; otherwise the default WHITE pen remains.
- Every live lexer token except skipped whitespace has a map entry.

## Token and word colors reference

### By token type (ZSS_COLOR_MAP)

| Color (display) | ZSS_TYPE_* | Lexer token(s) |
|-----------------|------------|----------------|
| WHITE | NONE | newline (whitespace tokens are skipped by the lexer) |
| DKPURPLE | STATNAME | stat |
| YELLOW | SYMBOL | command, hyperlink, hyperlinktext, comparisons, math ops, parens, category_*, collision_*, expr_* including pget |
| GREEN | TEXT | text, stringliteral, stringliteraldouble |
| CYAN | COMMENT | comment |
| DKRED | LABEL | label |
| WHITE | NUMBER | numberliteral |
| DKYELLOW | FLAGMOD | or, not, and |
| per-char | MUSIC | command_play (`#play` / `#bgplay`; see music table) |
| DKGREEN | COMMAND | command_if, command_else, command_while, command_repeat, command_waitfor, command_foreach, command_break, command_continue |
| DKCYAN | BLOCK | command_do, command_done |
| RED | COLOR | color_* (fg, bg, blink variants) |
| WHITE | DIR | direction tokens |
| LTGRAY | DIR_MOD | direction modifier tokens |

### By word (`ZSS_WORD_LIST_COLOR_MAP`)

`buildzsswordcolors()` fills a lowercase word → color map from `GADGET_ZSS_WORDS`. `zsswordcolor()` looks up `word.toLowerCase()`. Dedicated lexer tokens do not use this map.

| Color | Word list | Used for |
|-------|-----------|----------|
| DKYELLOW | flags | flag names |
| DKPURPLE | stats* | stat names in text |
| RED | colors | color words that lex as strings |
| WHITE | dirs | direction words that lex as strings |
| LTGRAY | dirmods | direction modifiers that lex as strings |
| YELLOW | objects, terrains, boards, palettes, charsets, loaders, categories, exprs, players, labels, books | kind / board / expr names |
| DKGREEN | roles, permissionconfigs, commandargmeta keywords | permission and command-arg words |

Default for unknown text words: **GREEN** (`ZSS_TYPE_TEXT`).

### Music (`#play` / `#bgplay` / bare `play` text)

`command_play` and text tokens matching `/^(play|bgplay) /i` are colored per character by `zsswordcolor()` → `zssplaywordcolor()`.

| Color | Constant | Used for |
|-------|----------|----------|
| DKGREEN | ZSS_TYPE_COMMAND | `play` / `bgplay` command name |
| LTGRAY | (setup) | setup text before notes |
| GREEN | ZSS_MUSIC_NOTE | notes |
| DKGREEN | ZSS_MUSIC_REST | rests (`x`) |
| PURPLE | ZSS_MUSIC_DRUM | drums |
| DKCYAN | ZSS_MUSIC_TIME | time letters |
| CYAN | ZSS_MUSIC_TIMEMOD | `3` and `.` |
| YELLOW | ZSS_MUSIC_OCTAVE | `+` / `-` |
| DKYELLOW | ZSS_MUSIC_PITCH | `#` / `!` |
| CYAN | (message) | text after `#` in a play phrase |

The ZNS line highlighter in `ops/infra/zns-zss-syntax.js` uses the same music color names.

## Special handling by token type

- **Stat tokens (`ZSS_TYPE_STATNAME`)**  
  - `statformat('', words, !!token.payload)` determines the stat subtype.  
  - Codepage-type stats (`board`, `object`, …) paint the whole token `ZSS_TYPE_STATNAME`.  
  - Name/value stats, including `viewit` and `runit`, paint the name `ZSS_TYPE_STATNAME` and the value `ZSS_TYPE_NUMBER`.  
  - Unknown stats paint `ZSS_TYPE_ERROR_LINE` (DKRED).

- **Symbol tokens (`ZSS_TYPE_SYMBOL`)**  
  - The entire token is colored YELLOW.

- **Text and music tokens**  
  - Color comes from `zsswordcolor(token.image)`, which can return a single color or an array.  
  - Array colors paint one cell per entry and stop at the token end.  
  - `$CENTER`, `$BONK`, `$TICKER`, `$TOAST`, `$ZAP`, fade/wipe/iris, `$SHAKE`, `$FLASH`, and `$RUMBLE` overlay as `ZSS_TYPE_DIRECTIVE` (DKGREEN).

## Word-level and music coloring

- **`zsswordcolor(word)`** uses the global word map, or an optional map argument. Lookup is case-insensitive. `play ` / `bgplay ` return a per-character color array.
- **`zssmusiccolor(char)`** maps a single music character to a color.
- **`buildzsswordcolors(words)`** rebuilds the global map when gadget word lists change.

## Clipping and coordinates

- **`clippedapplycolortoindexes(rowindex, startx, leftclip, rightclip, p1, p2, color, bg, context)`**  
  - `p1`/`p2` are columns relative to `startx` (line start; may be negative when panned).  
  - Absolute X is clipped to `[leftclip, rightclip]` before writing `context.color[]` and `context.bg[]`.

## Summary

| Step | Where | What |
|------|--------|------|
| Lex/parse | `ast.ts`, `lexer.ts` | Tokens with type, line, column, image |
| Fold by line | `component.tsx` | `row.tokens` per `EDITOR_CODE_ROW` |
| CLI lex | `terminalinputhelpers.ts` | One-line tokens; first `@` gets `payload` |
| Write text | `editorrows.tsx` / `terminal/input.tsx` | `writeplaintext()` then token colors |
| Token → color | `colors.ts` | `ZSS_COLOR_MAP`, `zsswordcolor`, stat formatting |
| Apply to buffer | `colors.ts` + `textformat.ts` | `applycodetokencolors` → `clippedapplycolortoindexes` |

The result is syntax highlighting by token type and semantics, with per-character color arrays and viewport-safe clipping. Colors live in the same buffer as the text.
