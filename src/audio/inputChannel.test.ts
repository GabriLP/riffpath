import { describe, expect, it } from 'vitest'
import { channelParameter, chooseInputChannel } from './inputChannel'

describe('input channel routing', () => {
  it('keeps explicit input choices', () => {
    expect(chooseInputChannel([.3, 0], 2, '1')).toBe(1)
    expect(chooseInputChannel([.3, 0], 1, '2')).toBe(2)
  })

  it('automatically follows the clearly active Scarlett channel', () => {
    expect(chooseInputChannel([.001, .08], 1, 'auto')).toBe(2)
    expect(chooseInputChannel([.07, .01], 2, 'auto')).toBe(1)
  })

  it('uses hysteresis and falls back to channel one for mono devices', () => {
    expect(chooseInputChannel([.01, .012], 1, 'auto')).toBe(1)
    expect(chooseInputChannel([0, .2], 2, 'auto', 1)).toBe(1)
    expect(channelParameter('auto')).toBe(0)
  })
})
