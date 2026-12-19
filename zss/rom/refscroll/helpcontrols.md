## remapping

Change bindings with `#controls` (also linked from `#admin`).

- select a row and press a key or gamepad button to add a bind
- clear a slot to leave that action dead until rebound
- `#controls bind reset` restores defaults

## keyboard input (defaults)

- arrow keys - $greenmove
- shift + arrow keys - $greeneditor / terminal select; in-game shoot (`inputshoot`)
- w / a / s / d - $greenshoot (`inputshoot`)
- z / x / c / v - $greenA / B / X / Y buttons
- q / e - $greenL1 / R1
- left / right ctrl - $greenL2 / R2 (`inputl2` / `inputr2`)
- enter - $greenok / accept
- escape - $greencancel / close
- tab - $greenmenu / layout (fixed)
- c - $greenquick CLI (also face button X by default)
- / or shift+? - $greenopen tape
- @ / 2 - $greenopen @ menu
- # / 3 - $greenopen # CLI

## controller input (defaults)

- left stick - $greenmove (diagonals hold both dirs)
- right stick - $greenshoot (`inputshoot`, diagonals hold both dirs)
- d-pad - $greenmove
- a / b / x / y - face buttons (`inputa` / `inputb` / `inputx` / `inputy`)
- left / right shoulder - $greenL1 / R1
- left / right trigger - $greenL2 / R2 (`inputl2` / `inputr2`)
- menu - $greenmenu / change layout (fixed)
- select - $greencycle display player / hold for sidebar (fixed)

Profiles are per controller `Gamepad.id`. Swap stick roles in `#controls`.

!helpmenu hk b " B " next;$ltgreyBack to help
