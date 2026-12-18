import { rozzttickactive } from 'zss/mapping/tick'

describe('tick object cycle phase (RoZZT Stats[])', () => {
  it('cycle-10 shooter stays off-phase when bullets append after it', () => {
    const shooterindex = 0
    const cycle = 10
    // Old bucket bug: each live bullet bumped index so t % 10 === index % 10
    // every tick. Insertion-order index stays 0 while bullets append.
    for (let bulletcount = 0; bulletcount <= 5; ++bulletcount) {
      for (let t = 0; t < 30; ++t) {
        const active = rozzttickactive(t, cycle, shooterindex)
        const wrongindex = shooterindex + bulletcount
        if (bulletcount > 0 && t % cycle === wrongindex % cycle) {
          // Would have been active under unstable run-list indexing.
          expect(active).toBe(t % cycle === shooterindex % cycle)
        }
      }
    }
    expect(rozzttickactive(0, cycle, shooterindex)).toBe(true)
    expect(rozzttickactive(1, cycle, shooterindex)).toBe(false)
    expect(rozzttickactive(10, cycle, shooterindex)).toBe(true)
  })
})
