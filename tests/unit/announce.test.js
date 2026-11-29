import { describe, expect, it } from 'vitest'
import { createAnnouncer } from '../../src/ui/announce.js'

describe('createAnnouncer', () => {
  it('writes each message into the region', () => {
    const region = /** @type {HTMLElement} */ ({ textContent: '' })
    const announce = createAnnouncer(region)
    announce('Column 1')
    expect(region.textContent).toBe('Column 1')
    announce('Column 2')
    expect(region.textContent).toBe('Column 2')
  })

  it('changes the text for a repeat, so it is read out again', () => {
    const region = /** @type {HTMLElement} */ ({ textContent: '' })
    const announce = createAnnouncer(region)
    announce('Stock, empty')
    const first = region.textContent
    announce('Stock, empty')
    const second = region.textContent
    announce('Stock, empty')

    expect(second).not.toBe(first)
    expect(region.textContent).not.toBe(second)
    expect(second?.trim()).toBe('Stock, empty')
  })
})
