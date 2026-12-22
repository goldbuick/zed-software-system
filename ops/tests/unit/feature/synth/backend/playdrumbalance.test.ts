import {
  PLAY_DRUM_BALANCE_MAX_DB,
  PLAY_DRUM_BALANCE_MIN_DB,
  PLAY_DRUM_TARGET_DRUM_MINUS_PLAY_DB,
  evalplaydrumbalancegate,
} from 'zss/feature/synth/backend/playdrumbalance'
import {
  TARGET_LEVEL_DBFS,
  TARGET_LEVEL_DRUM_DBFS,
} from 'zss/feature/synth/backend/targetlevel'

describe('playdrumbalance', () => {
  it('passes when drums sit ~2 dB below play mid RMS', () => {
    const gate = evalplaydrumbalancegate({
      playpeakdb: TARGET_LEVEL_DBFS,
      drumpeakdb: TARGET_LEVEL_DRUM_DBFS,
      drumminusplaydb: TARGET_LEVEL_DRUM_DBFS - TARGET_LEVEL_DBFS,
    })
    expect(gate.pass).toBe(true)
  })

  it('fails when play is much hotter than drums', () => {
    const gate = evalplaydrumbalancegate({
      playpeakdb: -2,
      drumpeakdb: -20,
      drumminusplaydb: -18,
    })
    expect(gate.pass).toBe(false)
  })

  it('fails when drum lead is above max band', () => {
    const gate = evalplaydrumbalancegate({
      playpeakdb: -4,
      drumpeakdb: 0,
      drumminusplaydb: 4,
    })
    expect(gate.pass).toBe(false)
    expect(gate.reasons[0]).toContain(String(PLAY_DRUM_BALANCE_MAX_DB))
  })

  it('uses target -2 dB band -4..0 at play -12 / drum -14', () => {
    expect(PLAY_DRUM_TARGET_DRUM_MINUS_PLAY_DB).toBe(-2)
    expect(PLAY_DRUM_BALANCE_MIN_DB).toBe(-4)
    expect(PLAY_DRUM_BALANCE_MAX_DB).toBe(0)
    expect(TARGET_LEVEL_DBFS).toBe(-12)
    expect(TARGET_LEVEL_DRUM_DBFS).toBe(-14)
  })
})
