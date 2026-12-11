import { describe, expect, it } from 'vitest'
import { betragBereinigen as b, betragFuerFeld } from './betrag'
import { centAusText } from './geld'

describe('Betragseingabe', () => {
  it.each([
    ['12', '12'], ['12,5', '12,5'], ['12,50', '12,50'], ['12,567', '12,56'],
    ['12.50', '12,50'], ['1.234,56', '1234,56'], ['1,234.56', '1234,56'], ['1.234', '1234'],
    ['1.234.567', '1234567'], ['12.5', '12,5'], ['1.23', '1,23'],
    ['1.234,56 €', '1234,56'], ['€ 5', '5'], ['-5', '5'], ['abc', ''], ['', ''],
    ['007', '7'], ['0', '0'], [',5', '0,5'], ['12,,5', '12,5'], ['1234567890123', '123456789'], ['12,', '12,'],
  ])('„%s“ → „%s“', (ein, aus) => {
    expect(b(ein)).toBe(aus)
  })
  it('zusammen mit centAusText', () => {
    expect(centAusText(b('1.234,56 €'))).toBe(123456)
    expect(centAusText(b('12,'))).toBe(1200)
  })
  it('Cent → Feld', () => {
    expect(betragFuerFeld(1250)).toBe('12,50')
    expect(betragFuerFeld(1200)).toBe('12')
    expect(betragFuerFeld(5)).toBe('0,05')
  })
})
