import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const CONFIG_H = join(
  process.cwd(),
  'zss/feature/synth/backend/daisy/native/zss/zss_config.h',
)

describe('native volume master consts', () => {
  const src = readFileSync(CONFIG_H, 'utf8')

  it('defines linear mute floor, drum bus, and razzle gains', () => {
    expect(src).toMatch(/constexpr float kVolMuteFloor = 0\.001f/)
    expect(src).toMatch(/constexpr float kDrumBusGain = 6\.980f/)
    expect(src).toMatch(/constexpr float kRazzleOutGain = 1\.f/)
  })

  it('does not define removed stem/makeup consts', () => {
    expect(src).not.toMatch(/kDrumStemVol/)
    expect(src).not.toMatch(/kMainLimiterMakeup/)
    expect(src).not.toMatch(/kBusVolDbPerDecade/)
  })
})
