import type { DEVICE } from 'zss/device'
import type { MESSAGE } from 'zss/device/types'
import { gadgetsynctick } from 'zss/device/vm/gadgetsynctick'
import { memoryfsvmcheckontick } from 'zss/device/vm/handlers/memoryfs'
import { normalizelayerzvariant } from 'zss/gadget/graphics/layerz'
import { ispresent } from 'zss/mapping/types'
import { memoryreadplayersonboard } from 'zss/memory/boardaccess'
import { memoryreadbookgadgetlayersforboard } from 'zss/memory/gadgetlayersflags'
import {
  memoryreadbookplayerboards,
  memoryreadeditboard,
} from 'zss/memory/playermanagement'
import {
  memoryreadgadgetlayers,
  memoryreadgadgetviewgraphics,
} from 'zss/memory/rendering'
import { memorytickloaders, memorytickmain } from 'zss/memory/runtime'
import {
  memoryreadfrozen,
  memoryreadhalt,
  memoryreadmainbook,
} from 'zss/memory/session'
import type { BOARD, BOOK } from 'zss/memory/types'
import { isperfdevbuild, readtickstats } from 'zss/perf/ticktimingstats'
import { perfmeasure } from 'zss/perf/ui'

/** Rebuild per-board gadget layer caches before gadgetsynctick reads them. */
function rebuildgadgetlayers(mainbook: BOOK, boards: BOARD[]) {
  const didrender: Record<string, boolean> = {}
  for (let b = 0; b < boards.length; ++b) {
    const board = boards[b]
    const store = memoryreadbookgadgetlayersforboard(mainbook, board.id)
    const players = memoryreadplayersonboard(board)
    let anyunder = false
    for (let p = 0; p < players.length; ++p) {
      if (memoryreadeditboard(players[p]) === 'under') {
        anyunder = true
      }
      const { graphics } = memoryreadgadgetviewgraphics(players[p], board)
      const mode = normalizelayerzvariant(graphics)
      if (!ispresent(didrender[`${board.id}:${mode}`])) {
        didrender[`${board.id}:${mode}`] = true
        store[mode] = memoryreadgadgetlayers(mode, board)
      }
    }
    if (anyunder && !ispresent(didrender[`${board.id}:flat`])) {
      didrender[`${board.id}:flat`] = true
      store.flat = memoryreadgadgetlayers('flat', board)
    }
  }
}

export function handleticktock(vm: DEVICE, _message: MESSAGE): void {
  void _message
  const t0 = isperfdevbuild() ? performance.now() : 0
  const mainbook = memoryreadmainbook()
  if (ispresent(mainbook) && !memoryreadfrozen()) {
    perfmeasure('vm:memorytickloaders', () => {
      memorytickloaders()
    })
    // Pre-tick boards drive sim; mid-tick #goto / edge exits can move players.
    const boards = memoryreadbookplayerboards(mainbook)
    // Pass halt into playeronly (name/usage drift preserved from boardrunner path).
    perfmeasure('vm:memorytickmain', () => {
      memorytickmain(mainbook.timestamp, boards, memoryreadhalt())
    })
    // Rebuild from post-tick boards so dest boards get layers before gadgetsynctick
    // (pre-tick snapshot misses dest and triggers void-fallback flashes of old content).
    // memorytickmain already called memoryensureboardready on pre-tick boards;
    // post-tick dest boards get ensureboardready inside memoryreadgadgetlayers.
    perfmeasure('vm:gadgetlayerscache', () => {
      rebuildgadgetlayers(mainbook, memoryreadbookplayerboards(mainbook))
    })
    perfmeasure('vm:gadgetsynctick', () => {
      gadgetsynctick(vm)
    })
    perfmeasure('vm:memoryfs', () => {
      memoryfsvmcheckontick(vm)
    })
  }
  if (isperfdevbuild()) {
    const elapsed = performance.now() - t0
    if (elapsed > 16) {
      // eslint-disable-next-line no-console -- dev-only slow tick diagnosis
      console.log(
        `[zss perf] slow ticktock ${elapsed.toFixed(1)}ms`,
        readtickstats().stages,
      )
    }
  }
}
