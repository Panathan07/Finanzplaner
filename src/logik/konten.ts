/**
 * Konten: Kontostand, Verlauf, „Gespart“, Prognose und Sparziel.
 *
 * Regeln:
 * - Eine Buchung passiert auf `konto` (ohne Angabe: Girokonto).
 * - Eine Umbuchung (`gegenkonto` gesetzt) bewegt Geld von `konto` nach `gegenkonto` und zählt nie als
 *   Einnahme oder Ausgabe.
 * - `startSaldo` ist der Stand zu Beginn von `startDatum`; Stände davor und danach ergeben sich aus den Buchungen.
 *   Ein eingegebener Stand enthält die Buchungen, die an dem Tag schon erfasst sind (`mitStand`).
 * - „Gespart“ = Umbuchungen von Alltagskonten (Giro, Bargeld) auf Sparkonten (Tagesgeld, Depot) minus zurück.
 */
import {
  BARGELD, GIROKONTO, istUmbuchung, kontoVon, neueKennung, UMBUCHUNG, type Buchung, type Dauerauftrag, type Konto, type KontoArt,
  type Zeitpunkt,
} from '../daten/modelle'
import type { Cent } from './geld'
import { monatsAnfang, plusMonate, tagesAnfang, tagesEnde } from './datum'
import { geplanteTermine, proMonat } from './planer'
import { summeBis } from './buchungsIndex'

// MARK: - Konten anlegen und ordnen

export const ART_TITEL: Record<KontoArt, string> = { giro: 'Girokonto', tagesgeld: 'Tagesgeld', bar: 'Bargeld', depot: 'Depot' }
export const ART_SYMBOL: Record<KontoArt, string> = { giro: 'landmark', tagesgeld: 'piggy-bank', bar: 'wallet', depot: 'chart-line' }
const ART_FARBE: Record<KontoArt, string> = { giro: '#007AFF', tagesgeld: '#34C759', bar: '#FF9500', depot: '#AF52DE' }
const ART_REIHENFOLGE: KontoArt[] = ['giro', 'bar', 'tagesgeld', 'depot']

export function istSparkonto(art: KontoArt): boolean {
  return art === 'tagesgeld' || art === 'depot'
}

export function neuesKonto(art: KontoArt, name?: string, jetzt: Zeitpunkt = Date.now()): Konto {
  return {
    kennung: art === 'giro' ? GIROKONTO : art === 'bar' ? BARGELD : neueKennung(),
    name: name?.trim() || ART_TITEL[art],
    art,
    startSaldo: 0,
    startDatum: null,
    erkennung: [],
    zinssatz: null,
    ziel: null,
    farbe: ART_FARBE[art],
    archiviert: false,
    erstelltAm: jetzt,
  }
}

/**
 * Alle Konten in fester Reihenfolge (Giro, Bargeld, Tagesgeld, Depot; archivierte zuletzt).
 * Das Girokonto ist immer dabei – fehlt es noch, als Vorlage ohne Stand.
 */
export function kontoListe(konten: readonly Konto[]): Konto[] {
  const liste = konten.some((k) => k.kennung === GIROKONTO) ? [...konten] : [neuesKonto('giro', undefined, 0), ...konten]
  return liste.sort((a, b) =>
    Number(a.archiviert) - Number(b.archiviert)
    || ART_REIHENFOLGE.indexOf(a.art) - ART_REIHENFOLGE.indexOf(b.art)
    || a.erstelltAm - b.erstelltAm)
}

/** Art eines Kontos – auch für Kennungen ohne Eintrag (z. B. nach dem Löschen) */
export function artVon(kennung: string, konten: readonly Konto[]): KontoArt {
  const k = konten.find((x) => x.kennung === kennung)
  if (k) return k.art
  if (kennung === GIROKONTO) return 'giro'
  if (kennung === BARGELD) return 'bar'
  return 'tagesgeld'
}

export function kontoName(kennung: string | null | undefined, konten: readonly Konto[]): string {
  const id = kennung ?? GIROKONTO
  return konten.find((k) => k.kennung === id)?.name ?? ART_TITEL[artVon(id, konten)]
}

// MARK: - Kontostand

/** Wirkung einer Buchung auf ein Konto (+ hinein, − hinaus, 0 = betrifft das Konto nicht) */
export function wirkung(b: Pick<Buchung, 'typ' | 'betrag' | 'konto' | 'gegenkonto'>, kennung: string): Cent {
  const von = kontoVon(b)
  if (istUmbuchung(b)) {
    if (b.gegenkonto === kennung && von === kennung) return 0
    if (b.gegenkonto === kennung) return b.betrag
    return von === kennung ? -b.betrag : 0
  }
  if (von !== kennung) return 0
  return b.typ === 'Einnahme' ? b.betrag : -b.betrag
}

/** Stand am Ende des Tages `t` – null, solange kein Startstand eingetragen ist */
export function kontostand(konto: Konto, buchungen: readonly Buchung[], t: Zeitpunkt = Date.now()): Cent | null {
  if (konto.startDatum === null) return null
  // Buchungen ab dem Starttag bis zum Zieltag kommen dazu; liegt das Ziel davor, werden die dazwischen abgezogen.
  // Beides ist: Laufsumme bis Zieltag − Laufsumme bis zum Tag vor dem Start (per Index nachgeschlagen).
  const start = tagesAnfang(konto.startDatum)
  return konto.startSaldo + summeBis(buchungen, konto.kennung, tagesAnfang(t)) - summeBis(buchungen, konto.kennung, start - 1)
}

/**
 * Konto mit dem bekannten Stand `stand` am Tag `datum`. Der Stand gilt einschließlich der Buchungen, die für
 * diesen Tag schon erfasst sind; was danach noch für den Tag eingetragen wird, kommt dazu.
 */
export function mitStand(konto: Konto, stand: Cent, datum: Zeitpunkt, buchungen: readonly Buchung[]): Konto {
  const tag = tagesAnfang(datum)
  let schon = 0
  for (const b of buchungen) if (tagesAnfang(b.datum) === tag) schon += wirkung(b, konto.kennung)
  return { ...konto, startSaldo: stand - schon, startDatum: tag }
}

/** Summe der Bewegungen eines Kontos im Zeitraum [von, bis] */
export function bewegung(kennung: string, buchungen: readonly Buchung[], von: Zeitpunkt, bis: Zeitpunkt): Cent {
  let s = 0
  for (const b of buchungen) if (b.datum >= von && b.datum <= bis) s += wirkung(b, kennung)
  return s
}

export interface StandPunkt {
  /** Monatsanfang */
  monat: Zeitpunkt
  /** Stand am Monatsende (beim laufenden Monat: heute) */
  stand: Cent
}

/** Stand eines Kontos am Ende des Tages t (null = unbekannt) – austauschbar, damit Depots ihren Wert liefern */
export type StandFunktion = (konto: Konto, t: Zeitpunkt) => Cent | null

/** Stand zum Ende der letzten `monate` Monate (ältester zuerst, der laufende Monat zuletzt) */
export function standVerlauf(
  konto: Konto, buchungen: readonly Buchung[], monate = 12, jetzt: Zeitpunkt = Date.now(),
  stand: StandFunktion = (k, t) => kontostand(k, buchungen, t),
): StandPunkt[] {
  if (stand(konto, jetzt) === null) return []
  const aktuell = monatsAnfang(jetzt)
  const punkte: StandPunkt[] = []
  for (let i = monate - 1; i >= 0; i--) {
    const m = plusMonate(aktuell, -i)
    const ende = i === 0 ? jetzt : plusMonate(m, 1) - 1
    punkte.push({ monat: m, stand: stand(konto, ende) ?? 0 })
  }
  return punkte
}

/** Gesamtvermögen: Summe aller (nicht archivierten) Konten mit eingetragenem Stand */
export function gesamtVerlauf(
  konten: readonly Konto[], buchungen: readonly Buchung[], monate = 12, jetzt: Zeitpunkt = Date.now(),
  stand: StandFunktion = (k, t) => kontostand(k, buchungen, t),
): StandPunkt[] {
  const mitStand = konten.filter((k) => !k.archiviert && stand(k, jetzt) !== null)
  const verlaeufe = mitStand.map((k) => standVerlauf(k, buchungen, monate, jetzt, stand))
  if (verlaeufe.length === 0) return []
  return verlaeufe[0].map((p, i) => ({ monat: p.monat, stand: verlaeufe.reduce((s, v) => s + v[i].stand, 0) }))
}

// MARK: - Gespart, Sparquote, Zinsen

/**
 * Gespart (positiv) bzw. entnommen (negativ): Umbuchungen von Alltagskonten auf Sparkonten minus zurück.
 * Umbuchungen zwischen Giro und Bargeld oder zwischen zwei Sparkonten zählen nicht.
 */
export function gespart(buchungen: readonly Buchung[], konten: readonly Konto[]): Cent {
  let s = 0
  for (const b of buchungen) {
    if (!istUmbuchung(b)) continue
    const von = istSparkonto(artVon(kontoVon(b), konten))
    const nach = istSparkonto(artVon(b.gegenkonto!, konten))
    if (!von && nach) s += b.betrag
    else if (von && !nach) s -= b.betrag
  }
  return s
}

/** Anteil des Gesparten an den Einnahmen (Zinsen zählen nicht als gespart) – null ohne Einnahmen */
export function sparquote(gespartBetrag: Cent, einnahmen: Cent): number | null {
  return einnahmen > 0 ? gespartBetrag / einnahmen : null
}

/** Zinsen bzw. Erträge eines Kontos: echte Einnahmen auf dem Konto im Zeitraum (ohne Umbuchungen) */
export function ertraege(kennung: string, buchungen: readonly Buchung[], von: Zeitpunkt, bis: Zeitpunkt): Cent {
  let s = 0
  for (const b of buchungen) {
    if (istUmbuchung(b) || b.typ !== 'Einnahme' || kontoVon(b) !== kennung) continue
    if (b.datum >= von && b.datum <= bis) s += b.betrag
  }
  return s
}

// MARK: - Planung: Rate, Prognose, Sparziel

/** Geplante Veränderung pro Monat aus Daueraufträgen (Sparraten hinein, Entnahmen und Ausgaben hinaus) */
export function monatsRate(kennung: string, auftraege: readonly Dauerauftrag[]): Cent {
  let s = 0
  for (const a of auftraege) {
    if (a.pausiert) continue
    s += Math.sign(wirkung({ ...a, betrag: 1 }, kennung)) * proMonat(a)
  }
  return s
}

export interface PrognosePunkt {
  /** Monatsanfang */
  monat: Zeitpunkt
  /** voraussichtlicher Stand am Monatsende */
  stand: Cent
  /** Zinsen in diesem Monat (Schätzung) */
  zinsen: Cent
}

/**
 * Voraussichtlicher Stand für die nächsten `monate` Monate: heutiger Stand + geplante Termine aus
 * Daueraufträgen + Zinsen mit dem eingetragenen Zinssatz (monatlich gutgeschrieben). Nur eine Schätzung.
 */
export function prognose(
  konto: Konto,
  buchungen: readonly Buchung[],
  auftraege: readonly Dauerauftrag[],
  monate: number,
  jetzt: Zeitpunkt = Date.now(),
): PrognosePunkt[] {
  let stand = kontostand(konto, buchungen, jetzt)
  if (stand === null) return []
  const satz = (konto.zinssatz ?? 0) / 10_000 / 12
  const relevante = auftraege.filter((a) => wirkung({ ...a, betrag: 1 }, konto.kennung) !== 0)
  const morgen = tagesAnfang(jetzt) + 86_400_000
  const punkte: PrognosePunkt[] = []
  let ab = morgen
  for (let i = 0; i < monate; i++) {
    const monat = plusMonate(monatsAnfang(jetzt), i)
    const ende = tagesEnde(plusMonate(monat, 1) - 1)
    for (const t of geplanteTermine([...relevante], ab, ende)) stand += wirkung({ ...t.auftrag, betrag: t.auftrag.betrag }, konto.kennung)
    ab = ende + 1
    const zinsen = Math.max(0, Math.round(stand * satz))
    stand += zinsen
    punkte.push({ monat, stand, zinsen })
  }
  return punkte
}

export interface SparzielStand {
  ziel: Cent
  stand: Cent
  /** 0 … 1 */
  anteil: number
  fehlt: Cent
  /** Monate bis zum Zieldatum (null ohne Datum) */
  monate: number | null
  /** nötige Rate pro Monat bis zum Zieldatum (null ohne Datum oder wenn erreicht) */
  noetig: Cent | null
  /** geplante Rate aus Daueraufträgen */
  rate: Cent
  erreicht: boolean
}

export function sparziel(konto: Konto, stand: Cent, rate: Cent, jetzt: Zeitpunkt = Date.now()): SparzielStand | null {
  if (!konto.ziel) return null
  const ziel = konto.ziel.betrag
  const fehlt = Math.max(0, ziel - stand)
  let monate: number | null = null
  if (konto.ziel.datum !== null) {
    const a = new Date(jetzt), z = new Date(konto.ziel.datum)
    monate = Math.max(0, (z.getFullYear() - a.getFullYear()) * 12 + z.getMonth() - a.getMonth())
  }
  const noetig = fehlt === 0 || monate === null ? null : Math.ceil(fehlt / Math.max(monate, 1))
  return {
    ziel, stand, anteil: ziel > 0 ? Math.min(1, Math.max(0, stand / ziel)) : 1, fehlt, monate, noetig, rate,
    erreicht: fehlt === 0,
  }
}

// MARK: - Umbuchungen

/** Text für eine Umbuchung: „Girokonto → Tagesgeld“ */
export function umbuchungText(b: { konto?: string | null; gegenkonto?: string | null }, konten: readonly Konto[]): string {
  return `${kontoName(kontoVon(b), konten)} → ${kontoName(b.gegenkonto, konten)}`
}

// MARK: - Bisherige Buchungen umwandeln

export interface UmwandelVorschlag {
  /** Ausgabe-Kategorie, unter der bisher gespart bzw. abgehoben wurde */
  kategorie: string
  /** Zielkonto der Umbuchungen */
  nach: string
  anzahl: number
  summe: Cent
  auftraege: number
}

const SPAR_WORT = /spar|r(ü|ue)cklage|tagesgeld|geldanlage|anlage|invest|etf|depot/i
const BAR_WORT = /bargeld|geldautomat|abhebung|^bar$/i

/**
 * Ausgabe-Kategorien, die eigentlich Umbuchungen sind („Sparen“ → Tagesgeld, „Bargeld“ → Bargeld),
 * mit Anzahl der betroffenen Buchungen – nur für vorhandene Zielkonten.
 */
export function umwandelVorschlaege(b: { buchungen: readonly Buchung[]; auftraege: readonly Dauerauftrag[]; konten: readonly Konto[] }): UmwandelVorschlag[] {
  const ziele: { art: KontoArt; wort: RegExp }[] = [{ art: 'tagesgeld', wort: SPAR_WORT }, { art: 'bar', wort: BAR_WORT }]
  const vorschlaege: UmwandelVorschlag[] = []
  for (const { art, wort } of ziele) {
    const ziel = b.konten.find((k) => k.art === art && !k.archiviert)
    if (!ziel) continue
    const gruppen = new Map<string, Buchung[]>()
    for (const x of b.buchungen) {
      if (istUmbuchung(x) || x.typ !== 'Ausgabe' || kontoVon(x) === ziel.kennung || !wort.test(x.kategorie)) continue
      gruppen.set(x.kategorie, [...(gruppen.get(x.kategorie) ?? []), x])
    }
    for (const [kategorie, liste] of gruppen) {
      vorschlaege.push({
        kategorie, nach: ziel.kennung, anzahl: liste.length, summe: liste.reduce((s, x) => s + x.betrag, 0),
        auftraege: b.auftraege.filter((a) => !istUmbuchung(a) && a.typ === 'Ausgabe' && a.kategorie === kategorie).length,
      })
    }
  }
  return vorschlaege
}

/** Alle Ausgaben (und Daueraufträge) der Kategorie werden zu Umbuchungen nach `nach` */
export function umwandeln(
  b: { buchungen: readonly Buchung[]; auftraege: readonly Dauerauftrag[] },
  kategorie: string,
  nach: string,
): { buchungen: Buchung[]; auftraege: Dauerauftrag[] } {
  const passt = (x: Buchung | Dauerauftrag) => !istUmbuchung(x) && x.typ === 'Ausgabe' && x.kategorie === kategorie && kontoVon(x) !== nach
  const neu = <T extends Buchung | Dauerauftrag>(x: T): T => ({ ...x, typ: 'Ausgabe', kategorie: UMBUCHUNG, gegenkonto: nach })
  return {
    buchungen: b.buchungen.filter(passt).map(neu),
    auftraege: b.auftraege.filter(passt).map(neu),
  }
}
