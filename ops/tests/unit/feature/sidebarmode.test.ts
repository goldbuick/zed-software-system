import {
  defaultsidebarmode,
  sidebarmodeother,
  togglesidebarmode,
  validatesidebarmode,
  writesidebarmode,
} from 'zss/feature/sidebarmode'
import { useDeviceData } from 'zss/gadget/device'

describe('sidebarmode', () => {
  beforeEach(() => {
    writesidebarmode('cycle')
  })

  it('validates and defaults', () => {
    expect(validatesidebarmode('split')).toBe('split')
    expect(validatesidebarmode('cycle')).toBe('cycle')
    expect(validatesidebarmode('nope')).toBe(defaultsidebarmode())
    expect(validatesidebarmode(undefined)).toBe('cycle')
  })

  it('toggles cycle and split', () => {
    expect(useDeviceData.getState().sidebarmode).toBe('cycle')
    expect(togglesidebarmode()).toBe('split')
    expect(useDeviceData.getState().sidebarmode).toBe('split')
    expect(togglesidebarmode()).toBe('cycle')
  })

  it('names the other mode for hold hint', () => {
    expect(sidebarmodeother('cycle')).toBe('split')
    expect(sidebarmodeother('split')).toBe('cycle')
  })
})
