import { describe, expect, it } from 'vitest'
import { PointerStrokeEventType } from '../src'

describe('flex-stroke-input exports', () => {
  it('exports types correctly', () => {
    const eventType: PointerStrokeEventType = 'down'
    expect(eventType).toBe('down')
  })
})
