import { describe, expect, it } from 'vitest'
import type { Dauerauftrag } from '../../daten/modelle'
import { neuesKonto } from '../../logik/konten'
import { abschnitte, betragMitVorzeichen, monatsSumme, statusText, vorschau } from './hilfen'

const tag = (j: number, m: number, t: number) => new Date(j, m - 1, t).getTime()

function auftrag(teil: Partial<Dauerauftrag> = {}): Dauerauftrag {
  return {
    kennung: 'A', titel: 'Miete', betrag: 50000, typ: 'Ausgabe', kategorie: 'Miete', notiz: '',
    start: tag(2026, 1, 1), intervall: 1, einheit: 'monate', endeArt: 'nie', ende: tag(2026, 12, 31),
    anzahl: 12, pausiert: false, gebuchtBis: null, erstelltAm: 0, ...teil,
  }
}

describe('abschnitte', () => {
  it('teilt in aktiv / pausiert / beendet und sortiert aktive nach nächstem Termin', () => {
    const spaet = auftrag({ kennung: 'spaet', start: tag(2030, 5, 1), erstelltAm: 1 })
    const frueh = auftrag({ kennung: 'frueh', start: tag(2030, 1, 1), erstelltAm: 2 })
    const pause = auftrag({ kennung: 'pause', pausiert: true })
    const ende = auftrag({ kennung: 'ende', endeArt: 'anzahl', anzahl: 1, gebuchtBis: tag(2026, 1, 1) })
    const r = abschnitte([spaet, pause, ende, frueh])
    expect(r.aktive.map((a) => a.kennung)).toEqual(['frueh', 'spaet'])
    expect(r.pausierte.map((a) => a.kennung)).toEqual(['pause'])
    expect(r.beendete.map((a) => a.kennung)).toEqual(['ende'])
  })
})

describe('monatsSumme', () => {
  it('rechnet auf einen Monat um', () => {
    const r = monatsSumme([
      auftrag({ betrag: 120000, einheit: 'jahre' }),
      auftrag({ typ: 'Einnahme', betrag: 300000 }),
    ])
    expect(r).toEqual({ einnahmen: 300000, ausgaben: 10000, sparen: 0 })
  })

  it('Sparrate auf ein Sparkonto zählt als Sparen, nicht als Ausgabe', () => {
    const tg = { ...neuesKonto('tagesgeld', 'Tagesgeld', 0), kennung: 'TG' }
    const r = monatsSumme([
      auftrag({ typ: 'Einnahme', betrag: 300000 }),
      auftrag({ kategorie: 'Umbuchung', betrag: 40000, gegenkonto: 'TG' }),
      auftrag({ kategorie: 'Umbuchung', betrag: 5000, gegenkonto: 'BARGELD' }),
    ], [tg])
    expect(r).toEqual({ einnahmen: 300000, ausgaben: 0, sparen: 40000 })
  })
})

describe('statusText', () => {
  it('zeigt nächsten Termin und Rest', () => {
    const a = auftrag({ endeArt: 'anzahl', anzahl: 3, gebuchtBis: tag(2026, 1, 1) })
    expect(statusText(a)).toBe(`Nächster: ${new Date(tag(2026, 2, 1)).toLocaleDateString('de-DE')} · noch 2×`)
    expect(statusText({ ...a, pausiert: true })).toBe('Pausiert')
    expect(statusText({ ...a, gebuchtBis: tag(2026, 3, 1) })).toBe('Beendet')
  })
})

describe('betragMitVorzeichen', () => {
  it('setzt + bzw. −', () => {
    expect(betragMitVorzeichen({ typ: 'Einnahme', betrag: 1250 })).toMatch(/^\+ 12,50/)
    expect(betragMitVorzeichen({ typ: 'Ausgabe', betrag: 1250 })).toMatch(/^− 12,50/)
  })
})

describe('vorschau', () => {
  it('gruppiert offene Termine nach Monat mit Saldo', () => {
    const jetzt = tag(2026, 1, 15)
    const g = vorschau([
      auftrag({ start: tag(2026, 1, 20), gebuchtBis: null }),
      auftrag({ kennung: 'B', typ: 'Einnahme', betrag: 200000, start: tag(2026, 2, 1) }),
      auftrag({ kennung: 'P', pausiert: true, start: tag(2026, 1, 20) }),
    ], 1, jetzt)
    expect(g.map((x) => x.monat)).toEqual([tag(2026, 1, 1), tag(2026, 2, 1)])
    expect(g[0].saldo).toBe(-50000)
    expect(g[1].termine).toHaveLength(1)   // Miete am 20.2. liegt nach dem Zeitraum
    expect(g[1].saldo).toBe(200000)
  })
})
