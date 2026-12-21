## remapping

Change bindings with `#controls` (also linked from `#admin`).

- type a comma list on each keyboard action (example: `3, #`)
- pad rows are buttons; type one INPUT (`MOVE_LEFT`, `ACTION_OK`) or one key (`Z`, `ENTER`)
- empty the field to leave that action or button dead until rebound
- keys: `A-Z` `0-9` `#` `@` `/` `?` `UP` `ENTER` `ESC` `L-CTRL` `CTRL+C`
- pick stick layout with the select row
- `#controls bind reset` restores defaults

## keyboard input (defaults)

- arrow keys - $greenmove
- shift + arrow keys - $greeneditor / terminal select; in-game shoot (`inputshoot`)
- w / a / s / d - $greenshoot (`inputshoot`)
- enter - $greenok / accept (`inputok`)
- escape - $greencancel / close (`inputcancel`)
- tab - $greenmenu / layout (`inputmenu`, fixed)
- c - $greenquick CLI
- / or shift+? - $greenopen tape
- # / 3 - $greenopen # CLI

## controller input (defaults)

- left stick - $greenmove (diagonals hold both dirs)
- right stick - $greenshoot (`inputshoot`, diagonals hold both dirs)
- d-pad - $greenmove
- a - $greenok / accept (`inputok`)
- b - $greencancel / close (`inputcancel`)
- x - $greenkey `Z`
- y - $greenkey `X`
- l1 - $greenkey `Q`
- r1 - $greenkey `E`
- l2 - $greenkey `L-CTRL`
- r2 - $greenkey `R-CTRL`
- l3 / r3 - unbound until mapped in `#controls`
- menu - $greenmenu / change layout (`inputmenu`, fixed)
- select - $greencycle display player / hold for sidebar (fixed)

One pad map applies to every controller. Pick stick layout in `#controls`.

!helpmenu hk b " B " next;$ltgreyBack to help
