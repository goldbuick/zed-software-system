import { useInspector, useTape } from 'zss/gadget/data/zustandstores'
import { useGadgetInputBlocked } from 'zss/screens/screenui/gadgetinputblocked'

import { InspectorPts } from './pts'
import { InspectorSelect } from './select'

export function InspectorComponent({ z }: { z?: number }) {
  const inspector = useTape((state) => state.inspector)
  const ptssize = useInspector((state) => state.pts.length)
  const inputblocked = useGadgetInputBlocked()
  if (inputblocked || (!inspector && ptssize === 0)) {
    return null
  }
  return (
    <group position-z={z}>
      {inspector && <InspectorSelect stackz={z ?? 0} />}
      {ptssize > 0 && <InspectorPts stackz={z ?? 0} />}
    </group>
  )
}
