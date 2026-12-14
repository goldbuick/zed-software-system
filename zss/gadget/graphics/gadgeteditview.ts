import type { LAYER } from 'zss/gadget/data/types'

export type GADGET_LAYER_FROM = 'layers' | 'over' | 'under'

export type GADGET_EDIT_VIEW<T> = {
  main: T[]
  mainfrom: GADGET_LAYER_FROM
  inset: T[]
  insetfrom: GADGET_LAYER_FROM
  /** Standing-board over layers. Empty while the under board fills the main view. */
  over: T[]
  showover: boolean
  showexits: boolean
}

/** Which layer lists fill the main view and the corner inset. */
export function gadgeteditview<T = LAYER>(
  editboard: unknown,
  layers: T[],
  over: T[],
  under: T[],
): GADGET_EDIT_VIEW<T> {
  if (editboard === 'under') {
    return {
      main: under,
      mainfrom: 'under',
      inset: layers,
      insetfrom: 'layers',
      over: [],
      showover: false,
      showexits: false,
    }
  }
  return {
    main: layers,
    mainfrom: 'layers',
    inset: under,
    insetfrom: 'under',
    over,
    showover: true,
    showexits: true,
  }
}
