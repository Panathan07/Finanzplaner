import { describe, expect, it } from 'vitest'
import type { Buchung, Dauerauftrag, Vorlage } from '../daten/modelle'
import { buchungSichern, vorlageEintragen } from './buchungen'

const tag = (j: number, m: number, t: number) => new Date(j, m - 1, t).getTime()

const buchung: Buchung = {
  kennung: 'B1', titel: 'Fitness', betrag: 2990, datum: tag(2026, 2, 1), typ: 'Ausgabe', kategorie: 'Sport',
  notiz: '', wiederkehrend: true, dauerauftragID: null,
}

describe('buchungSichern', () => {
  it('ohne Wiederholung: nur die Buchung', () => {
    expect(buchungSichern({ bewertungen: [] }, buchung)).toEqual({ sichern: { buchungen: [buchung] } })
  })

  it('mit Wiederholung: Auftrag, erste Buchung und Termine bis heute zusammen', () => {
    const a: Dauerauftrag = {
      kennung: 'A1', titel: 'Fitness', betrag: 2990, typ: 'Ausgabe', kategorie: 'Sport', notiz: '',
      start: tag(2026, 2, 1), intervall: 1, einheit: 'monate', endeArt: 'nie', ende: 0, anzahl: 0,
      pausiert: false, gebuchtBis: tag(2026, 2, 1), erstelltAm: 0,
    }
    const r = buchungSichern({ bewertungen: [] }, buchung, a, tag(2026, 4, 10))
    const [erste, ...weitere] = r.sichern!.buchungen!
    expect(erste).toEqual({ ...buchung, dauerauftragID: 'A1', wiederkehrend: false })
    expect(weitere.map((b) => b.datum)).toEqual([tag(2026, 3, 1), tag(2026, 4, 1)])
    expect(r.sichern!.auftraege![0].gebuchtBis).toBe(tag(2026, 4, 1))
  })
})

describe('vorlageEintragen', () => {
  const v: Vorlage = {
    kennung: 'V1', name: 'Bäcker', titel: 'Bäcker', betrag: 450, typ: 'Ausgabe', kategorie: 'Essen',
    notiz: '', wiederkehrend: false, nutzungen: 2, erstelltAm: 0,
  }
  it('mit Betrag: Nutzung zählen und Buchung eintragen – ein Satz', () => {
    const r = vorlageEintragen(v, tag(2026, 4, 3))
    expect(r.vorlage.nutzungen).toBe(3)
    expect(r.buchung?.betrag).toBe(450)
    expect(r.aenderung).toEqual({ sichern: { vorlagen: [r.vorlage], buchungen: [r.buchung] } })
  })
  it('ohne Betrag: nur die Nutzung, keine Buchung', () => {
    const r = vorlageEintragen({ ...v, betrag: null }, tag(2026, 4, 3))
    expect(r.buchung).toBeNull()
    expect(r.aenderung).toEqual({ sichern: { vorlagen: [r.vorlage] } })
  })
})
