import { describe, expect, it } from 'vitest'
import { BARGELD, GIROKONTO, summe, type Buchung, type Dauerauftrag, type Konto } from '../daten/modelle'
import {
  bewegung, ertraege, gesamtVerlauf, gespart, kontoListe, kontostand, mitStand, monatsRate, neuesKonto, prognose, sparquote,
  sparziel, standVerlauf, umbuchungText, wirkung,
} from './konten'

const tag = (j: number, m: number, d: number) => new Date(j, m - 1, d).getTime()
const jetzt = tag(2026, 12, 13)

let nr = 0
const buchung = (datum: number, betrag: number, typ: 'Einnahme' | 'Ausgabe', extra: Partial<Buchung> = {}): Buchung => ({
  kennung: `b${++nr}`, titel: 'x', betrag, datum, typ, kategorie: 'Sonstiges', notiz: '', wiederkehrend: false,
  dauerauftragID: null, ...extra,
})
const umbuchung = (datum: number, betrag: number, von: string, nach: string) =>
  buchung(datum, betrag, 'Ausgabe', { konto: von === GIROKONTO ? null : von, gegenkonto: nach, kategorie: 'Umbuchung' })

const giro: Konto = { ...neuesKonto('giro', undefined, 0), startSaldo: 100000, startDatum: tag(2026, 12, 1) }
const tg: Konto = { ...neuesKonto('tagesgeld', 'Tagesgeld', 1), kennung: 'TG', startSaldo: 500000, startDatum: tag(2026, 12, 1), zinssatz: 300 }
const bar: Konto = { ...neuesKonto('bar', undefined, 2), startSaldo: 5000, startDatum: tag(2026, 12, 1) }
const konten = [giro, tg, bar]

const buchungen: Buchung[] = [
  buchung(tag(2026, 11, 28), 250000, 'Einnahme'),             // Gehalt Nov (vor dem Start)
  umbuchung(tag(2026, 11, 30), 20000, GIROKONTO, 'TG'),      // Sparrate Nov
  buchung(tag(2026, 12, 3), 4567, 'Ausgabe'),                // REWE (Giro)
  umbuchung(tag(2026, 12, 5), 10000, GIROKONTO, BARGELD),    // Abhebung
  buchung(tag(2026, 12, 6), 1200, 'Ausgabe', { konto: BARGELD }),   // Bäcker bar
  umbuchung(tag(2026, 12, 10), 30000, GIROKONTO, 'TG'),      // Sparrate Dez
  buchung(tag(2026, 12, 11), 1250, 'Einnahme', { konto: 'TG', kategorie: 'Zinsen & Dividenden' }),
  umbuchung(tag(2026, 12, 12), 5000, 'TG', GIROKONTO),       // Entnahme
]

describe('Konten', () => {
  it('Girokonto ist immer dabei, feste Reihenfolge', () => {
    expect(kontoListe([tg]).map((k) => k.kennung)).toEqual([GIROKONTO, 'TG'])
    expect(kontoListe([tg, bar, giro]).map((k) => k.art)).toEqual(['giro', 'bar', 'tagesgeld'])
    expect(kontoListe([{ ...tg, archiviert: true }, bar]).map((k) => k.art)).toEqual(['giro', 'bar', 'tagesgeld'])
  })

  it('Wirkung einer Buchung je Konto', () => {
    const u = umbuchung(0, 100, GIROKONTO, 'TG')
    expect([wirkung(u, GIROKONTO), wirkung(u, 'TG'), wirkung(u, BARGELD)]).toEqual([-100, 100, 0])
    expect(wirkung(buchung(0, 50, 'Einnahme'), GIROKONTO)).toBe(50)
    expect(wirkung(buchung(0, 50, 'Ausgabe', { konto: BARGELD }), GIROKONTO)).toBe(0)
  })

  it('rechnet den Stand vorwärts und rückwärts vom Startstand', () => {
    expect(kontostand(giro, buchungen, jetzt)).toBe(100000 - 4567 - 10000 - 30000 + 5000)
    expect(kontostand(tg, buchungen, jetzt)).toBe(500000 + 30000 + 1250 - 5000)
    expect(kontostand(bar, buchungen, jetzt)).toBe(5000 + 10000 - 1200)
    // vor dem Start: Sparrate und Gehalt im November herausrechnen
    expect(kontostand(giro, buchungen, tag(2026, 11, 29))).toBe(100000 + 20000)
    expect(kontostand(giro, buchungen, tag(2026, 11, 27))).toBe(100000 + 20000 - 250000)
    expect(kontostand({ ...giro, startDatum: null }, buchungen, jetzt)).toBeNull()
  })

  it('eingegebener Stand enthält die Buchungen des Tages, spätere zählen dazu', () => {
    // Am 6.12. (Bäcker schon erfasst) sind laut Portemonnaie 138 € da
    const b = mitStand(bar, 13800, tag(2026, 12, 6) + 15 * 3600_000, buchungen)
    expect(b.startDatum).toBe(tag(2026, 12, 6))
    expect(kontostand(b, buchungen, tag(2026, 12, 6))).toBe(13800)
    expect(kontostand(b, buchungen, tag(2026, 12, 5))).toBe(13800 + 1200)
    expect(kontostand(b, buchungen, tag(2026, 12, 4))).toBe(13800 + 1200 - 10000)
    // danach noch am selben Tag: Eis für 3 €
    const spaeter = [...buchungen, buchung(tag(2026, 12, 6), 300, 'Ausgabe', { konto: BARGELD })]
    expect(kontostand(b, spaeter, jetzt)).toBe(13800 - 300)
  })

  it('Verlauf und Gesamtvermögen', () => {
    const v = standVerlauf(tg, buchungen, 3, jetzt)
    expect(v.map((p) => p.stand)).toEqual([480000, 500000, 526250])
    const g = gesamtVerlauf(konten, buchungen, 2, jetzt)
    expect(g[1].stand).toBe(kontostand(giro, buchungen, jetzt)! + kontostand(tg, buchungen, jetzt)! + kontostand(bar, buchungen, jetzt)!)
    expect(bewegung('TG', buchungen, tag(2026, 12, 1), jetzt)).toBe(26250)
  })

  it('Gespart zählt nur Giro/Bargeld ↔ Sparkonto, Umbuchungen sind keine Ausgaben', () => {
    const dez = buchungen.filter((b) => b.datum >= tag(2026, 12, 1))
    expect(gespart(dez, konten)).toBe(30000 - 5000)          // Abhebung zählt nicht
    expect(summe(dez, 'Ausgabe')).toBe(4567 + 1200)           // ohne Umbuchungen
    expect(summe(dez, 'Einnahme')).toBe(1250)                 // Entnahme ist keine Einnahme
    expect(sparquote(25000, 250000)).toBe(0.1)
    expect(sparquote(25000, 0)).toBeNull()
    expect(ertraege('TG', buchungen, tag(2026, 1, 1), jetzt)).toBe(1250)
    expect(umbuchungText(buchungen[1], konten)).toBe('Girokonto → Tagesgeld')
  })

  it('Prognose mit Sparrate und Zinsen', () => {
    const sparrate: Dauerauftrag = {
      kennung: 'S', titel: 'Sparen', betrag: 30000, typ: 'Ausgabe', kategorie: 'Umbuchung', notiz: '', start: tag(2026, 10, 15),
      intervall: 1, einheit: 'monate', endeArt: 'nie', ende: 0, anzahl: 12, pausiert: false, gebuchtBis: tag(2026, 12, 15) - 86_400_000 * 5,
      erstelltAm: 0, konto: null, gegenkonto: 'TG',
    }
    expect(monatsRate('TG', [sparrate])).toBe(30000)
    expect(monatsRate(GIROKONTO, [sparrate])).toBe(-30000)
    const p = prognose(tg, buchungen, [sparrate], 3, jetzt)
    const start = kontostand(tg, buchungen, jetzt)!
    // Dezember: +300 € am 15., dann 0,25 % Zinsen
    const dez = start + 30000
    expect(p[0].zinsen).toBe(Math.round(dez * 0.0025))
    expect(p[0].stand).toBe(dez + p[0].zinsen)
    expect(p[2].stand).toBeGreaterThan(p[1].stand + 30000)
    // ohne Zinssatz: nur Raten
    expect(prognose({ ...tg, zinssatz: null }, buchungen, [sparrate], 2, jetzt).map((x) => x.stand)).toEqual([start + 30000, start + 60000])
  })

  it('Sparziel', () => {
    const z = sparziel({ ...tg, ziel: { betrag: 1000000, datum: tag(2027, 6, 30) } }, 526250, 30000, jetzt)!
    expect(z).toMatchObject({ fehlt: 473750, monate: 6, noetig: Math.ceil(473750 / 6), erreicht: false })
    expect(z.anteil).toBeCloseTo(0.52625)
    expect(sparziel({ ...tg, ziel: { betrag: 100000, datum: null } }, 526250, 0, jetzt)).toMatchObject({ erreicht: true, noetig: null, anteil: 1 })
    expect(sparziel(tg, 0, 0, jetzt)).toBeNull()
  })
})
