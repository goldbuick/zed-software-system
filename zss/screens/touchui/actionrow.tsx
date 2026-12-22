import { registerterminalopen, registerterminalquickopen } from 'zss/device/api'
import { registerreadplayer } from 'zss/device/registerplayer'
import { SOFTWARE } from 'zss/device/session'
import { toggletouchsidebarside } from 'zss/feature/touchsidebarside'
import { INPUT } from 'zss/gadget/data/types'
import { useTape } from 'zss/gadget/data/zustandstores'
import { inputdown, inputup, triggerhotkey } from 'zss/gadget/userinput'

import { ACTION_ROW_ROW_PITCH, actionrowkeyx } from './layout'
import { ToggleKey } from './togglekey'

type KEYSPEC = {
  letters: string
  onToggle: () => void
}

type ActionRowProps = {
  /** Available dock width in chars (edge-to-edge key span). */
  width: number
  /** Top char row of the first key row. */
  y?: number
}

function KeyRow({
  keys,
  width,
  y,
}: {
  keys: KEYSPEC[]
  width: number
  y: number
}) {
  return (
    <>
      {keys.map((key, i) => (
        <ToggleKey
          key={`${key.letters}-${i}`}
          x={actionrowkeyx(width, keys.length, i)}
          y={y}
          letters={key.letters}
          onToggle={key.onToggle}
        />
      ))}
    </>
  )
}

export function ActionRow({ width, y = 0 }: ActionRowProps) {
  const player = registerreadplayer()
  const editoropen = useTape((state) => state.editor.open)
  const terminalopen = useTape((state) => state.terminal.open)

  let row1: KEYSPEC[]
  let row2: KEYSPEC[]

  if (editoropen) {
    row1 = [
      {
        letters: 'esc',
        onToggle: () => {
          inputdown(0, INPUT.ACTION_CANCEL)
          inputup(0, INPUT.ACTION_CANCEL)
        },
      },
      {
        letters: 'cut',
        onToggle: () => triggerhotkey('x', { ctrl: true }),
      },
      {
        letters: 'copy',
        onToggle: () => triggerhotkey('c', { ctrl: true }),
      },
      {
        letters: 'paste',
        onToggle: () => triggerhotkey('v', { ctrl: true }),
      },
    ]
    row2 = [
      {
        letters: 'undo',
        onToggle: () => triggerhotkey('z', { ctrl: true }),
      },
      {
        letters: 'save',
        onToggle: () => triggerhotkey('s', { ctrl: true }),
      },
      {
        letters: 'play',
        onToggle: () => triggerhotkey('p', { ctrl: true }),
      },
      {
        letters: 'enter',
        onToggle: () => {
          inputdown(0, INPUT.ACTION_OK)
          inputup(0, INPUT.ACTION_OK)
        },
      },
    ]
  } else if (terminalopen) {
    row1 = [
      {
        letters: 'esc',
        onToggle: () => {
          inputdown(0, INPUT.ACTION_CANCEL)
          inputup(0, INPUT.ACTION_CANCEL)
        },
      },
      {
        letters: 'tab',
        onToggle: () => {
          inputdown(0, INPUT.ACTION_MENU)
          inputup(0, INPUT.ACTION_MENU)
        },
      },
      {
        letters: 'prev',
        onToggle: () => {
          inputdown(0, INPUT.CTRL)
          inputdown(0, INPUT.MOVE_UP)
          inputup(0, INPUT.MOVE_UP)
          inputup(0, INPUT.CTRL)
        },
      },
      {
        letters: 'next',
        onToggle: () => {
          inputdown(0, INPUT.CTRL)
          inputdown(0, INPUT.MOVE_DOWN)
          inputup(0, INPUT.MOVE_DOWN)
          inputup(0, INPUT.CTRL)
        },
      },
    ]
    row2 = [
      {
        letters: 'side',
        onToggle: () => toggletouchsidebarside(),
      },
      {
        letters: 'save',
        onToggle: () => triggerhotkey('s', { ctrl: true }),
      },
      {
        letters: 'play',
        onToggle: () => triggerhotkey('p', { ctrl: true }),
      },
      {
        letters: 'enter',
        onToggle: () => {
          inputdown(0, INPUT.ACTION_OK)
          inputup(0, INPUT.ACTION_OK)
        },
      },
    ]
  } else {
    row1 = [
      {
        letters: 'esc',
        onToggle: () => {
          inputdown(0, INPUT.ACTION_CANCEL)
          inputup(0, INPUT.ACTION_CANCEL)
        },
      },
      {
        letters: 'tab',
        onToggle: () => {
          inputdown(0, INPUT.ACTION_MENU)
          inputup(0, INPUT.ACTION_MENU)
        },
      },
      {
        letters: 'c',
        onToggle: () => {
          registerterminalquickopen(SOFTWARE, player, '')
        },
      },
      {
        letters: '?',
        onToggle: () => registerterminalopen(SOFTWARE, player, '#'),
      },
    ]
    row2 = [
      {
        letters: 'side',
        onToggle: () => toggletouchsidebarside(),
      },
      {
        letters: 'save',
        onToggle: () => triggerhotkey('s', { ctrl: true }),
      },
      {
        letters: 'play',
        onToggle: () => triggerhotkey('p', { ctrl: true }),
      },
      {
        letters: 'enter',
        onToggle: () => {
          inputdown(0, INPUT.ACTION_OK)
          inputup(0, INPUT.ACTION_OK)
        },
      },
    ]
  }

  return (
    <>
      <KeyRow keys={row1} width={width} y={y} />
      <KeyRow keys={row2} width={width} y={y + ACTION_ROW_ROW_PITCH} />
    </>
  )
}
