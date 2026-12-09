import {
  hostfamilycyclenext,
  hostfamilyhandoffafterclose,
  hostfamilylistcandidates,
  hostfamilyscrollclearplayer,
  hostfamilyscrollisopen,
  hostfamilyscrollupdatascroll,
  resethostfamilyscrollstate,
} from 'zss/device/hostfamilyscroll'
import {
  registerreaddisplayplayer,
  registerwriteplayer,
} from 'zss/device/registerplayer'

describe('hostfamilyscroll display hand-off', () => {
  const login = 'pid_hostplayer01'
  const local1 = `${login}local1`
  const local2 = `${login}local2`

  beforeEach(() => {
    resethostfamilyscrollstate()
    registerwriteplayer(login)
  })

  it('auto-switches display on first scroll open', () => {
    const apply = hostfamilyscrollupdatascroll(local1, 3)
    expect(apply.displaychanged).toBe(true)
    expect(registerreaddisplayplayer()).toBe(local1)
    expect(hostfamilyscrollisopen(local1)).toBe(true)
  })

  it('does not steal when another host-family scroll is already open', () => {
    hostfamilyscrollupdatascroll(login, 2)
    expect(registerreaddisplayplayer()).toBe(login)

    const apply = hostfamilyscrollupdatascroll(local1, 4)
    expect(apply.displaychanged).toBe(false)
    expect(registerreaddisplayplayer()).toBe(login)
    expect(hostfamilyscrollisopen(local1)).toBe(true)
  })

  it('hands off to another open scroll when display closes', () => {
    hostfamilyscrollupdatascroll(login, 2)
    hostfamilyscrollupdatascroll(local1, 3)
    expect(registerreaddisplayplayer()).toBe(login)

    const apply = hostfamilyscrollupdatascroll(login, 0)
    expect(apply.displaychanged).toBe(true)
    expect(registerreaddisplayplayer()).toBe(local1)
  })

  it('cycles candidates wrapping', () => {
    const candidates = hostfamilylistcandidates(login, [local1, local2])
    expect(hostfamilycyclenext(candidates, login)).toBe(local1)
    expect(hostfamilycyclenext(candidates, local1)).toBe(local2)
    expect(hostfamilycyclenext(candidates, local2)).toBe(login)
  })

  it('handoffafterclose skips closed player', () => {
    hostfamilyscrollupdatascroll(login, 1)
    hostfamilyscrollupdatascroll(local1, 1)
    hostfamilyscrollupdatascroll(local2, 1)
    const candidates = hostfamilylistcandidates(login, [local1, local2])
    // pretend login closed — next with open scroll
    const next = hostfamilyhandoffafterclose(candidates, login)
    expect(next).toBe(local1)
  })

  it('snaps display to login when cleared local was display', () => {
    hostfamilyscrollupdatascroll(local1, 2)
    expect(registerreaddisplayplayer()).toBe(local1)
    const snapped = hostfamilyscrollclearplayer(local1)
    expect(snapped).toBe(true)
    expect(registerreaddisplayplayer()).toBe(login)
    expect(hostfamilyscrollisopen(local1)).toBe(false)
  })
})
