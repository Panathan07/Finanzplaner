import { describe, expect, it } from 'vitest'
import { centAusText, euro } from './geld'

describe('Geld', () => {
  it('formatiert deutsch', () => {
    expect(euro(1250)).toBe('12,50 €')
    expect(euro(123456)).toBe('1.234,56 €')
  })
  it('liest Beträge', () => {
    expect(centAusText('12,5')).toBe(1250)
    expect(centAusText('12')).toBe(1200)
    expect(centAusText('1.234,56')).toBe(123456)
    expect(centAusText('0,1')).toBe(10)
  })
  it('lehnt Ungültiges ab', () => {
    expect(centAusText('')).toBeNull()
    expect(centAusText('0')).toBeNull()
    expect(centAusText('abc')).toBeNull()
    expect(centAusText('1,234')).toBeNull()
  })
})
