/**
 * Index über die Buchungen – einmal je Buchungsliste aufgebaut, danach Nachschlagen statt Durchlaufen.
 *
 * Der Index hängt an der Identität des Arrays (WeakMap): Jede Änderung erzeugt eine neue Liste
 * (`aenderungAnwenden`), also auch einen neuen Index. Listen dürfen deshalb nach dem ersten Nachschlagen
 * nicht mehr an Ort und Stelle verändert werden – in der App passiert das nie.
 *
 * - Konten: je Konto die Buchungstage aufsteigend mit Laufsumme der Wirkung → Kontostand per Binärsuche.
 * - Depot: Käufe/Verkäufe je Depot und Wertpapier, nach Datum.
 */
import { istUmbuchung, kontoVon, type Buchung, type Zeitpunkt } from '../daten/modelle'
import { tagesAnfang } from './datum'
import type { Cent } from './geld'

/** Bewegungen eines Kontos: `tage[i]` aufsteigend, `summen[i + 1]` = Summe der Wirkungen bis einschließlich Tag i */
interface KontoReihe {
  tage: Zeitpunkt[]
  summen: Cent[]
}

interface Index {
  konten: Map<string, KontoReihe>
  /** Depot → Wertpapier (null = ohne Zuordnung) → Umbuchungen nach Datum */
  depots: Map<string, Map<string | null, Buchung[]>>
  /** Depot → alle Umbuchungen nach Datum */
  depotsAlle: Map<string, Buchung[]>
}

const cache = new WeakMap<readonly Buchung[], Index>()

function aufbauen(buchungen: readonly Buchung[]): Index {
  // Rohdaten: je Konto Paare (Tag, Wirkung)
  const roh = new Map<string, { tag: number; w: number }[]>()
  const dazu = (konto: string, tag: number, w: number) => {
    if (w === 0) return
    let l = roh.get(konto)
    if (!l) roh.set(konto, (l = []))
    l.push({ tag, w })
  }
  const depotsAlle = new Map<string, Buchung[]>()
  for (const b of buchungen) {
    const tag = tagesAnfang(b.datum)
    const von = kontoVon(b)
    if (istUmbuchung(b)) {
      const nach = b.gegenkonto!
      if (nach === von) continue
      dazu(nach, tag, b.betrag)
      dazu(von, tag, -b.betrag)
      // Jede Umbuchung ist ein möglicher Depot-Fluss für beide beteiligten Konten
      for (const k of [nach, von]) {
        let l = depotsAlle.get(k)
        if (!l) depotsAlle.set(k, (l = []))
        l.push(b)
      }
    } else {
      dazu(von, tag, b.typ === 'Einnahme' ? b.betrag : -b.betrag)
    }
  }

  const konten = new Map<string, KontoReihe>()
  for (const [k, l] of roh) {
    l.sort((a, b) => a.tag - b.tag)
    const tage: number[] = [], summen: number[] = [0]
    for (const { tag, w } of l) {
      if (tage.length > 0 && tage[tage.length - 1] === tag) summen[summen.length - 1] += w
      else { tage.push(tag); summen.push(summen[summen.length - 1] + w) }
    }
    konten.set(k, { tage, summen })
  }

  const depots = new Map<string, Map<string | null, Buchung[]>>()
  for (const [k, l] of depotsAlle) {
    l.sort((a, b) => a.datum - b.datum)
    const je = new Map<string | null, Buchung[]>()
    for (const b of l) {
      const w = b.wertpapier ?? null
      let x = je.get(w)
      if (!x) je.set(w, (x = []))
      x.push(b)
    }
    depots.set(k, je)
  }
  return { konten, depots, depotsAlle }
}

function index(buchungen: readonly Buchung[]): Index {
  let i = cache.get(buchungen)
  if (!i) cache.set(buchungen, (i = aufbauen(buchungen)))
  return i
}

/** Anzahl Einträge in `tage`, die ≤ x sind */
function bisEinschliesslich(tage: readonly number[], x: number): number {
  let lo = 0, hi = tage.length
  while (lo < hi) {
    const mitte = (lo + hi) >>> 1
    if (tage[mitte] <= x) lo = mitte + 1
    else hi = mitte
  }
  return lo
}

/** Summe der Wirkungen auf das Konto für alle Buchungstage ≤ `tag` (Tagesanfang) */
export function summeBis(buchungen: readonly Buchung[], konto: string, tag: Zeitpunkt): Cent {
  const r = index(buchungen).konten.get(konto)
  return r ? r.summen[bisEinschliesslich(r.tage, tag)] : 0
}

/**
 * Umbuchungen, die `depot` betreffen, nach Datum (nur lesen!).
 * `wertpapier`: undefined = alle, null = ohne Zuordnung, sonst nur dieses Papier.
 */
export function depotUmbuchungen(buchungen: readonly Buchung[], depot: string, wertpapier?: string | null): readonly Buchung[] {
  const i = index(buchungen)
  if (wertpapier === undefined) return i.depotsAlle.get(depot) ?? []
  return i.depots.get(depot)?.get(wertpapier) ?? []
}
