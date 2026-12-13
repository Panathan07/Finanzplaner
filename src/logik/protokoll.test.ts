import { describe, expect, it } from 'vitest'
import { leererBestand } from '../daten/arten'
import { beispiel } from '../daten/beispiele.test-hilfe'
import type { Bestand, Buchung } from '../daten/modelle'
import { anfuegen, ausAenderung, PROTOKOLL_LAENGE, protokollText, unterschied, type ProtokollEintrag } from './protokoll'

const b = (kennung: string, titel: string, betrag = 100): Buchung => ({ ...beispiel(1).buchungen, kennung, titel, betrag })
const start: Bestand = { ...leererBestand(), buchungen: [b('A', 'Bäcker'), b('B', 'Kino')], konten: [beispiel(1).konten] }

describe('Änderungsprotokoll', () => {
  it('zählt einen Änderungssatz: neu, geändert, gelöscht – Unverändertes zählt nicht', () => {
    const e = ausAenderung(start, {
      sichern: { buchungen: [b('A', 'Bäcker', 250), b('B', 'Kino'), b('C', 'Miete')] },
      loeschen: { konten: [beispiel(1).konten.kennung, 'gibts-nicht'] },
    }, 'Eingabe', 5)!
    expect(e).toMatchObject({ zeit: 5, quelle: 'Eingabe' })
    expect(e.arten).toEqual({ buchungen: { neu: 1, geaendert: 1, geloescht: 0 }, konten: { neu: 0, geaendert: 0, geloescht: 1 } })
    expect(e.beispiele).toEqual(['Bäcker', 'Miete', 'Tagesgeld'])
    expect(protokollText(e)).toBe('1 Buchung neu, 1 geändert · 1 Konto gelöscht')
  })

  it('ganze Listen und ganze Bestände werden verglichen', () => {
    const k2 = { ...beispiel(2).konten, name: 'Notgroschen' }
    expect(ausAenderung(start, { konten: [k2] }, 'Eingabe')!.arten.konten).toEqual({ neu: 1, geaendert: 0, geloescht: 1 })

    const neu = structuredClone(start)   // neue Objekte, gleicher Inhalt
    expect(unterschied(start, neu, 'Abgleich')).toBeNull()
    neu.buchungen.push(b('D', 'Kino'), b('E', 'Kino'))
    neu.buchungen.shift()
    const e = unterschied(start, neu, 'Abgleich')!
    expect(protokollText(e)).toBe('2 Buchungen neu, 1 gelöscht')
    expect(e.beispiele).toEqual(['Kino', 'Bäcker'])
  })

  it('leere Änderung ergibt keinen Eintrag; höchstens 100 Einträge', () => {
    expect(ausAenderung(start, { sichern: { buchungen: [b('A', 'Bäcker')] } }, 'Eingabe')).toBeNull()
    let liste: ProtokollEintrag[] = []
    for (let i = 0; i < 130; i++) liste = anfuegen(liste, { zeit: i, quelle: 'Planer', arten: {}, beispiele: [] })
    expect(liste).toHaveLength(PROTOKOLL_LAENGE)
    expect(liste[0].zeit).toBe(129)
  })
})
