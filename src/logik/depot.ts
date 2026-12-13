/**
 * Depot: wohin das Geld geht, was zurückkommt und was es ungefähr wert ist.
 *
 * Regeln (siehe PLAN-DEPOT.md):
 * - Ein Kauf ist eine Umbuchung Giro → Depot mit `wertpapier`, ein Verkauf eine Umbuchung Depot → Giro.
 *   Eine Dividende ist eine Einnahme mit `wertpapier` (auf dem Girokonto).
 * - „Eingezahlt“ = Käufe − Verkäufe (netto), dazu ein optionaler Bestand von vor der App.
 * - Wert am Tag t = letzte Bewertung ≤ t + Käufe − Verkäufe seitdem; ohne Bewertung = eingezahlt.
 *   Die App kennt keine Kurse – der Wert ist immer „Stand vom …“.
 * - FIFO nur mit bekannten Stückzahlen; sonst kein Ergebnis (keine Schätzung).
 */
import {
  istUmbuchung, kontoVon, neueKennung, type Bewertung, type Buchung, type Konto, type Wertpapier, type WertpapierArt, type Zeitpunkt,
} from '../daten/modelle'
import type { Cent } from './geld'
import { tagesAnfang } from './datum'
import { kontostand, wirkung, type StandFunktion } from './konten'

export interface DepotDaten {
  wertpapiere?: readonly Wertpapier[]
  bewertungen?: readonly Bewertung[]
}

/** Stück werden in Millionstel gespeichert (Bruchstücke aus Sparplänen) */
export const STUECK_FAKTOR = 1_000_000

export const ART_NAMEN: Record<WertpapierArt, string> = {
  etf: 'ETF', aktie: 'Aktie', fonds: 'Fonds', anleihe: 'Anleihe', sonstiges: 'Sonstiges',
}

const FARBEN = ['#AF52DE', '#5856D6', '#007AFF', '#32ADE6', '#34C759', '#FF9500', '#FF2D55', '#A2845E']

export function neuesWertpapier(depot: string, name: string, vorhanden: readonly Wertpapier[] = [], jetzt: Zeitpunkt = Date.now()): Wertpapier {
  const frei = FARBEN.find((f) => !vorhanden.some((w) => w.farbe === f)) ?? FARBEN[vorhanden.length % FARBEN.length]
  return {
    kennung: neueKennung(), depot, name: name.trim(), isin: null, wkn: null, art: 'etf', waehrung: 'EUR', farbe: frei,
    archiviert: false, erstelltAm: jetzt,
  }
}

/** Wertpapiere eines Depots (nicht archivierte zuerst, dann nach Anlage) */
export function wertpapiereVon(depot: string, d: DepotDaten): Wertpapier[] {
  return (d.wertpapiere ?? []).filter((w) => w.depot === depot)
    .sort((a, b) => Number(a.archiviert) - Number(b.archiviert) || a.erstelltAm - b.erstelltAm)
}

export function bewertungsKennung(wertpapier: string, datum: Zeitpunkt): string {
  return `${wertpapier}|${tagesAnfang(datum)}`
}

/** Neue bzw. ersetzte Bewertung (höchstens eine je Wertpapier und Tag) */
export function bewertungSetzen(liste: readonly Bewertung[], b: Omit<Bewertung, 'kennung'>): Bewertung[] {
  const neu: Bewertung = { ...b, datum: tagesAnfang(b.datum), kennung: bewertungsKennung(b.wertpapier, b.datum) }
  return [...liste.filter((x) => x.kennung !== neu.kennung), neu]
}

// MARK: - Geldflüsse

/** Kauf (+) bzw. Verkauf (−) eines Wertpapiers: Wirkung der Umbuchung auf das Depot; 0 = kein Depot-Fluss */
export function fluss(b: Buchung, depot: string): Cent {
  return istUmbuchung(b) ? wirkung(b, depot) : 0
}

/** Ist die Buchung eine Dividende/Ausschüttung eines Wertpapiers? */
export function istDividende(b: Buchung): boolean {
  return !istUmbuchung(b) && b.typ === 'Einnahme' && !!b.wertpapier
}

/** Käufe und Verkäufe des Depots bzw. eines Wertpapiers (null = ohne Zuordnung), nach Datum */
export function fluesse(buchungen: readonly Buchung[], depot: string, wertpapier?: string | null): Buchung[] {
  return buchungen
    .filter((b) => fluss(b, depot) !== 0 && (wertpapier === undefined || (b.wertpapier ?? null) === wertpapier))
    .sort((a, b) => a.datum - b.datum)
}

export interface Eingezahlt {
  /** Käufe (Summe, positiv) */
  kaeufe: Cent
  /** Verkäufe (Summe der Erlöse, positiv) */
  verkaeufe: Cent
  /** Käufe − Verkäufe + Bestand von vor der App */
  netto: Cent
}

/** Eingezahlt bis einschließlich Tag `t` (je Wertpapier bzw. `null` = ohne Zuordnung) */
export function eingezahlt(w: Wertpapier | null, depot: string, buchungen: readonly Buchung[], t: Zeitpunkt = Date.now()): Eingezahlt {
  const bis = tagesAnfang(t)
  let kaeufe = 0, verkaeufe = 0
  for (const b of fluesse(buchungen, depot, w?.kennung ?? null)) {
    if (tagesAnfang(b.datum) > bis) continue
    const f = fluss(b, depot)
    if (f > 0) kaeufe += f
    else verkaeufe -= f
  }
  const vorher = w?.vorher && tagesAnfang(w.vorher.datum) <= bis ? w.vorher.eingezahlt : 0
  return { kaeufe, verkaeufe, netto: vorher + kaeufe - verkaeufe }
}

// MARK: - Wert

export interface WertStand {
  /** ungefährer Wert in Euro */
  wert: Cent
  /** Datum der zugrunde liegenden Bewertung (null = nur aus Einzahlungen gerechnet) */
  stand: Zeitpunkt | null
  /** Stück, wenn bekannt (Millionstel) */
  stueck: number | null
  /** Stückzahl enthält Schätzungen (Sparplan) */
  geschaetzt: boolean
}

/** Letzte Bewertung eines Wertpapiers bis Tag `t` */
export function letzteBewertung(wertpapier: string, bewertungen: readonly Bewertung[] = [], t: Zeitpunkt = Date.now()): Bewertung | null {
  const bis = tagesAnfang(t)
  let beste: Bewertung | null = null
  for (const b of bewertungen) if (b.wertpapier === wertpapier && b.datum <= bis && (!beste || b.datum > beste.datum)) beste = b
  return beste
}

/** Ungefährer Wert eines Wertpapiers am Tag `t` */
export function wertpapierWert(w: Wertpapier, buchungen: readonly Buchung[], bewertungen: readonly Bewertung[] = [], t: Zeitpunkt = Date.now()): WertStand {
  const bis = tagesAnfang(t)
  const bew = letzteBewertung(w.kennung, bewertungen, t)
  const ab = bew ? bew.datum : null
  let wert = bew ? bew.wert : (w.vorher && tagesAnfang(w.vorher.datum) <= bis ? w.vorher.eingezahlt : 0)
  let stueck: number | null = bew ? bew.stueck : w.vorher ? (w.vorher.stueck ?? null) : 0
  let geschaetzt = false
  for (const b of fluesse(buchungen, w.depot, w.kennung)) {
    const tag = tagesAnfang(b.datum)
    if (tag > bis || (ab !== null && tag <= ab)) continue
    const f = fluss(b, w.depot)
    wert += f
    if (stueck !== null) {
      if (b.stueck === null || b.stueck === undefined) stueck = null
      else {
        stueck += f > 0 ? b.stueck : -b.stueck
        if (b.stueckGeschaetzt) geschaetzt = true
      }
    }
  }
  return { wert: Math.max(0, wert), stand: bew ? bew.datum : null, stueck: stueck !== null ? Math.max(0, stueck) : null, geschaetzt }
}

export interface DepotStand {
  wert: Cent
  eingezahlt: Cent
  /** älteste der jeweils letzten Bewertungen (null = keine) */
  stand: Zeitpunkt | null
  /** jüngste Bewertung */
  neuesteBewertung: Zeitpunkt | null
  /** nicht zugeordnete Käufe − Verkäufe */
  ohneZuordnung: Cent
}

/** Wert und Einzahlungen des ganzen Depots am Tag `t` */
export function depotStand(depot: Konto, buchungen: readonly Buchung[], d: DepotDaten, t: Zeitpunkt = Date.now()): DepotStand {
  let wert = 0, einz = 0
  let stand: Zeitpunkt | null = null, neueste: Zeitpunkt | null = null
  for (const w of wertpapiereVon(depot.kennung, d)) {
    const ws = wertpapierWert(w, buchungen, d.bewertungen, t)
    wert += ws.wert
    einz += eingezahlt(w, depot.kennung, buchungen, t).netto
    if (ws.stand !== null) {
      stand = stand === null ? ws.stand : Math.min(stand, ws.stand)
      neueste = neueste === null ? ws.stand : Math.max(neueste, ws.stand)
    }
  }
  const ohne = eingezahlt(null, depot.kennung, buchungen, t).netto
  return { wert: wert + Math.max(0, ohne), eingezahlt: einz + ohne, stand, neuesteBewertung: neueste, ohneZuordnung: ohne }
}

/** Hat das Depot schon irgendetwas (Wertpapiere oder Umbuchungen)? Sonst gilt sein Stand als „fehlt“. */
export function hatInhalt(depot: Konto, buchungen: readonly Buchung[], d: DepotDaten): boolean {
  return wertpapiereVon(depot.kennung, d).length > 0 || buchungen.some((b) => fluss(b, depot.kennung) !== 0)
}

/**
 * Wert eines Kontos am Ende des Tages `t`: Konten → Kontostand, Depot → ungefährer Wert der Wertpapiere.
 * null, solange nichts bekannt ist.
 */
export function kontowert(konto: Konto, buchungen: readonly Buchung[], d: DepotDaten, t: Zeitpunkt = Date.now()): Cent | null {
  if (konto.art !== 'depot') return kontostand(konto, buchungen, t)
  return hatInhalt(konto, buchungen, d) ? depotStand(konto, buchungen, d, t).wert : null
}

/** Stand-Funktion für Verlauf und Gesamt: Depots mit ihrem Wert, sonst Kontostand */
export function wertFunktion(buchungen: readonly Buchung[], d: DepotDaten): StandFunktion {
  return (k, t) => kontowert(k, buchungen, d, t)
}

/** Nach so vielen Tagen ohne neuen Wert erinnert die App ans Aktualisieren */
export const WERT_ALT_TAGE = 60

/** Ist der eingetragene Wert alt (oder fehlt er, obwohl schon Geld im Depot ist)? */
export function wertVeraltet(s: DepotStand, jetzt: Zeitpunkt = Date.now()): boolean {
  if (s.neuesteBewertung === null) return s.eingezahlt > 0
  return tagesAnfang(jetzt) - s.neuesteBewertung > WERT_ALT_TAGE * 86_400_000
}

// MARK: - Zurück aus dem Depot

/** Dividenden (Summe) eines Wertpapiers bzw. aller Wertpapiere eines Depots im Zeitraum */
export function dividenden(buchungen: readonly Buchung[], wertpapiere: ReadonlySet<string>, von: Zeitpunkt, bis: Zeitpunkt): Cent {
  let s = 0
  for (const b of buchungen) if (istDividende(b) && wertpapiere.has(b.wertpapier!) && b.datum >= von && b.datum <= bis) s += b.betrag
  return s
}

export interface JahrZurueck {
  jahr: number
  verkaeufe: Cent
  dividenden: Cent
  /** Gewinn laut Abrechnung (nur Verkäufe, bei denen er eingetragen ist) */
  gewinn: Cent
}

/** Was je Jahr aus dem Depot zurückkam (neuestes Jahr zuerst) */
export function zurueckJeJahr(depot: string, buchungen: readonly Buchung[], d: DepotDaten): JahrZurueck[] {
  const eigene = new Set(wertpapiereVon(depot, d).map((w) => w.kennung))
  const jahre = new Map<number, JahrZurueck>()
  const zu = (t: Zeitpunkt) => {
    const j = new Date(t).getFullYear()
    let e = jahre.get(j)
    if (!e) { e = { jahr: j, verkaeufe: 0, dividenden: 0, gewinn: 0 }; jahre.set(j, e) }
    return e
  }
  for (const b of buchungen) {
    const f = fluss(b, depot)
    if (f < 0) {
      const e = zu(b.datum)
      e.verkaeufe -= f
      e.gewinn += b.gewinn ?? 0
    } else if (istDividende(b) && eigene.has(b.wertpapier!)) zu(b.datum).dividenden += b.betrag
  }
  return [...jahre.values()].sort((a, b) => b.jahr - a.jahr)
}

// MARK: - FIFO

export interface FifoVerkauf {
  kennung: string
  datum: Zeitpunkt
  erloes: Cent
  /** verbrauchter Einstand nach FIFO */
  einstand: Cent
  /** Gewinn laut Abrechnung, sonst erlös − Einstand */
  gewinn: Cent
  laut: 'abrechnung' | 'fifo'
}

export interface FifoErgebnis {
  /** Einstand der verbliebenen Stück */
  einstand: Cent
  /** verbliebene Stück (Millionstel) */
  stueck: number
  verkaeufe: FifoVerkauf[]
  /** Stückzahlen enthalten Schätzungen */
  geschaetzt: boolean
}

/**
 * Einstand nach FIFO: Käufe bilden Posten (älteste zuerst), ein Verkauf verbraucht die ältesten zuerst.
 * null, wenn bei einem Kauf oder Verkauf die Stückzahl fehlt (dann wird nicht geschätzt).
 */
export function fifo(w: Wertpapier, buchungen: readonly Buchung[]): FifoErgebnis | null {
  const posten: { stueck: number; betrag: Cent }[] = []
  let geschaetzt = false
  if (w.vorher && w.vorher.eingezahlt > 0) {
    if (!w.vorher.stueck) return null
    posten.push({ stueck: w.vorher.stueck, betrag: w.vorher.eingezahlt })
  }
  const verkaeufe: FifoVerkauf[] = []
  for (const b of fluesse(buchungen, w.depot, w.kennung)) {
    if (!b.stueck || b.stueck <= 0) return null
    if (b.stueckGeschaetzt) geschaetzt = true
    const f = fluss(b, w.depot)
    if (f > 0) { posten.push({ stueck: b.stueck, betrag: f }); continue }
    let rest = b.stueck, einstand = 0
    while (rest > 0 && posten.length > 0) {
      const p = posten[0]
      if (p.stueck <= rest) {
        einstand += p.betrag
        rest -= p.stueck
        posten.shift()
      } else {
        const anteil = Math.round(p.betrag * rest / p.stueck)
        einstand += anteil
        p.betrag -= anteil
        p.stueck -= rest
        rest = 0
      }
    }
    if (rest > 0) return null // mehr verkauft als bekannt
    const erloes = -f
    const laut = b.gewinn !== null && b.gewinn !== undefined ? 'abrechnung' : 'fifo'
    verkaeufe.push({ kennung: b.kennung, datum: b.datum, erloes, einstand, gewinn: laut === 'abrechnung' ? b.gewinn! : erloes - einstand, laut })
  }
  return {
    einstand: posten.reduce((s, p) => s + p.betrag, 0),
    stueck: posten.reduce((s, p) => s + p.stueck, 0),
    verkaeufe,
    geschaetzt,
  }
}

// MARK: - Gespart nach Ziel

export interface GespartZiel {
  /** Konto-Kennung bzw. bei Depots die Wertpapier-Kennung (`depot` = Konto) */
  kennung: string
  name: string
  farbe: string
  depot: string | null
  betrag: Cent
}

/**
 * „Gespart“ aufgeteilt nach Ziel: Tagesgeld-Konten einzeln, Depots je Wertpapier
 * (Umbuchungen ohne Wertpapier als „Depot (ohne Zuordnung)“). Nur Ziele mit Bewegung, größte zuerst.
 */
export function gespartNachZiel(buchungen: readonly Buchung[], konten: readonly Konto[], d: DepotDaten): GespartZiel[] {
  const art = (k: string) => konten.find((x) => x.kennung === k)?.art
  const spar = (k: string) => { const a = art(k); return a === 'tagesgeld' || a === 'depot' }
  const ziele = new Map<string, GespartZiel>()
  const add = (kontoKennung: string, wp: string | null | undefined, betrag: Cent) => {
    const konto = konten.find((x) => x.kennung === kontoKennung)
    const papier = konto?.art === 'depot' && wp ? (d.wertpapiere ?? []).find((w) => w.kennung === wp) : undefined
    const kennung = papier ? papier.kennung : kontoKennung
    let z = ziele.get(kennung)
    if (!z) {
      z = papier
        ? { kennung, name: papier.name, farbe: papier.farbe, depot: kontoKennung, betrag: 0 }
        : { kennung, name: konto ? (konto.art === 'depot' ? `${konto.name} (ohne Zuordnung)` : konto.name) : 'Sparkonto', farbe: konto?.farbe ?? '#8E8E93', depot: konto?.art === 'depot' ? kontoKennung : null, betrag: 0 }
      ziele.set(kennung, z)
    }
    z.betrag += betrag
  }
  for (const b of buchungen) {
    if (!istUmbuchung(b)) continue
    const von = kontoVon(b), nach = b.gegenkonto!
    if (!spar(von) && spar(nach)) add(nach, b.wertpapier, b.betrag)
    else if (spar(von) && !spar(nach)) add(von, b.wertpapier, -b.betrag)
  }
  return [...ziele.values()].filter((z) => z.betrag !== 0).sort((a, b) => b.betrag - a.betrag)
}

/** „Gespart“ je Konto (Depots zusammengefasst) – für die kurze Aufteilung im Monat, größte zuerst */
export function gespartNachKonto(ziele: readonly GespartZiel[], konten: readonly Konto[]): { kennung: string; name: string; betrag: Cent }[] {
  const je = new Map<string, { kennung: string; name: string; betrag: Cent }>()
  for (const z of ziele) {
    const kennung = z.depot ?? z.kennung
    const e = je.get(kennung) ?? { kennung, name: konten.find((k) => k.kennung === kennung)?.name ?? z.name, betrag: 0 }
    e.betrag += z.betrag
    je.set(kennung, e)
  }
  return [...je.values()].filter((e) => e.betrag !== 0).sort((a, b) => b.betrag - a.betrag)
}

// MARK: - Anzeige von Stück und Kursen

/** „12,5“ bzw. „0,123456“ Stück aus Millionstel */
export function stueckText(millionstel: number): string {
  return (millionstel / STUECK_FAKTOR).toLocaleString('de-DE', { maximumFractionDigits: 6 })
}

/** „12,5“ → 12_500_000; null bei ungültiger Eingabe */
export function stueckAusText(text: string): number | null {
  const t = text.trim().replace(/\./g, '').replace(',', '.')
  if (t === '' || !/^\d+(\.\d{1,6})?$/.test(t)) return null
  const [ganz, nach = ''] = t.split('.')
  const wert = Number(ganz) * STUECK_FAKTOR + Number(nach.padEnd(6, '0'))
  return Number.isSafeInteger(wert) ? wert : null
}

/** ISIN prüfen (Länderkennung, 9 Zeichen, Prüfziffer nach Luhn) */
export function isinGueltig(isin: string): boolean {
  const s = isin.replace(/\s/g, '').toUpperCase()
  if (!/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(s)) return false
  const ziffern = [...s.slice(0, 11)].map((c) => (/\d/.test(c) ? c : String(c.charCodeAt(0) - 55))).join('')
  let summe = 0
  for (let i = 0; i < ziffern.length; i++) {
    let z = Number(ziffern[ziffern.length - 1 - i])
    if (i % 2 === 0) { z *= 2; if (z > 9) z -= 9 }
    summe += z
  }
  return (10 - (summe % 10)) % 10 === Number(s[11])
}
