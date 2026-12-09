import { useWriteText } from 'zss/gadget/writetext'
import { writerowchevrons } from 'zss/screens/panel/activerow'

/** Side chevrons for the selected sidebar row (no marquee +2). */
export function SidebarCursor({
  row,
  left = 0,
  right,
}: {
  row: number
  left?: number
  right?: number
}) {
  const context = useWriteText()
  writerowchevrons(context, row, left, right ?? context.width - 1)
  return null
}
