import { def, handler, tasksonly } from '../../../helpers'
import type { TaskDef } from '../../../types'
import {
  rundaisyregendaisydrumparityfixtures,
  rundaisyregensosvoicefixtures,
} from '../daisy'

export const OPS_FIXTURES_SYNTH_TASKS: TaskDef[] = [
  tasksonly(
    'daisy:fixtures:regen:all',
    'Regenerate Daisy synth parity fixtures under ops/fixtures/synth/',
    [
      'daisy:build',
      'daisy:fixtures:regen:drums',
      'daisy:fixtures:regen:sos-voice',
    ],
    { tags: ['slow'] },
  ),
  def('daisy:fixtures:regen:drums', {
    description: 'Regenerate daisy drum parity fixtures',
    run: handler(rundaisyregendaisydrumparityfixtures),
  }),
  def('daisy:fixtures:regen:sos-voice', {
    description: 'Regenerate SOS voice parity fixtures',
    run: handler(rundaisyregensosvoicefixtures),
  }),
]
