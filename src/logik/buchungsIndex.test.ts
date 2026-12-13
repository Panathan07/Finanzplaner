import { describe, expect, it } from 'vitest'
import type { Buchung, Konto } from '../daten/modelle'
import { tagesAnfang } from './datum'
import { fluss } from './depot'
import { kontostand, neuesKonto, wirkung } from './konten'
import { depotUmbuchungen } from './buchungsIndex'

/** Die frühere Rechenweise (alle Buchungen durchlaufen) als Vergleich */
function kontostandEinfach(konto: Konto, buchungen: readonly Buchung[], t: number): number | null {
  if (konto.startDatum === null) return null
  const start = tagesAnfang(konto.startDatum), ziel = tagesAnfang(t)
  let stand = konto.startSaldo
  for (const b of buchungen) {
    const w = wirkung(b, konto.kennung)
    const tag = tagesAnfang(b.datum)
    if (tag >= start && tag <= ziel) stand += w
    else if (tag < start && tag > ziel) stand -= w
  }
  return stand
}

/** Kleiner fester Zufallsgenerator, damit der Test immer gleich läuft */
function zufall(saat: number) {
  return () => ((saat = (saat * 1103515245 + 12345) % 2 ** 31) / 2 ** 31)
}

const TAG = 86_400_000
const BASIS = new Date(2026, 0, 1).getTime()
const KONTEN = ['GIROKONTO', 'TG', 'BAR', 'D']

function daten(n: number, r: () => number): Buchung[] {
  const liste: Buchung[] = []
  for (let i = 0; i < n; i++) {
    const umbuchung = r() < 0.3
    const von = KONTEN[Math.floor(r() * 4)]
    const nach = KONTEN[Math.floor(r() * 4)]
    liste.push({
      kennung: `B${i}`, titel: '', betrag: Math.floor(r() * 10000), datum: BASIS + Math.floor(r() * 90) * TAG + Math.floor(r() * 20) * 3_600_000,
      typ: r() < 0.4 ? 'Einnahme' : 'Ausgabe', kategorie: umbuchung ? 'Umbuchung' : 'X', notiz: '', wiederkehrend: false, dauerauftragID: null,
      konto: von === 'GIROKONTO' ? null : von, ...(umbuchung ? { gegenkonto: nach, wertpapier: r() < 0.5 ? `W${Math.floor(r() * 3)}` : null } : {}),
    })
  }
  return liste
}

describe('Buchungsindex', () => {
  it('Kontostand per Index = Kontostand durch Durchlaufen (Zufallsdaten, Start vor/nach dem Ziel)', () => {
    const r = zufall(42)
    const buchungen = daten(800, r)
    for (const kennung of KONTEN) {
      for (const startTag of [0, 20, 45, 89, 120]) {
        const konto = { ...neuesKonto('tagesgeld', 'x', 0), kennung, startSaldo: 5000, startDatum: BASIS + startTag * TAG + 7_200_000 }
        for (let tag = -5; tag < 100; tag += 3) {
          const t = BASIS + tag * TAG + 50_000_000
          expect(kontostand(konto, buchungen, t), `${kennung} Start ${startTag} Tag ${tag}`).toBe(kontostandEinfach(konto, buchungen, t))
        }
      }
    }
  })

  it('ohne Startstand: null', () => {
    expect(kontostand({ ...neuesKonto('tagesgeld', 'x', 0), startDatum: null }, daten(10, zufall(1)), BASIS)).toBeNull()
  })

  it('Depot-Umbuchungen je Wertpapier, nach Datum – wie gefiltert', () => {
    const buchungen = daten(500, zufall(7))
    for (const w of [undefined, null, 'W0', 'W1', 'W2']) {
      const erwartet = buchungen
        .filter((b) => fluss(b, 'D') !== 0 && (w === undefined || (b.wertpapier ?? null) === w))
        .sort((a, b) => a.datum - b.datum)
      expect(depotUmbuchungen(buchungen, 'D', w).filter((b) => fluss(b, 'D') !== 0)).toEqual(erwartet)
    }
  })

  it('neue Liste → neuer Index (Änderungen werden nie übersehen)', () => {
    const konto = { ...neuesKonto('giro', 'x', 0), kennung: 'GIROKONTO', startSaldo: 0, startDatum: BASIS }
    const a = daten(50, zufall(3))
    const vorher = kontostand(konto, a, BASIS + 200 * TAG)!
    const b = [...a, { ...a[0], kennung: 'NEU', konto: null, gegenkonto: null, typ: 'Einnahme' as const, betrag: 1234, kategorie: 'X' }]
    expect(kontostand(konto, b, BASIS + 200 * TAG)).toBe(vorher + 1234)
  })
})
