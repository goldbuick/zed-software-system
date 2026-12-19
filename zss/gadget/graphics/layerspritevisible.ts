/**
 * Player sprites hide only when the caller asks (exit previews).
 * Passing `layers` is not that signal: split panes also pass layers.
 */
export function layerspritevisible(
  sprite: { pid?: string },
  hideplayer?: boolean,
): boolean {
  return !hideplayer || !sprite.pid
}
