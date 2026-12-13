/**
 * Bankumsätze → Vorschau für den Import: bereinigte Buchung, automatische Kategorie (nur Kategorien
 * der App, typische Bank-Kategorien werden vorab angelegt), doppelte Buchungen und Buchungen aus
 * Daueraufträgen erkennen.
 */
import { anzeigeTitel, FALLBACK, neueKennung, type Buchung, type BuchungsTyp, type Dauerauftrag, type Kategorie, type Zeitpunkt } from '../../daten/modelle'
import { tagesAnfang } from '../datum'
import { freieFarbe } from '../kategorien'
import { normalisiert, THEMEN, themaPasstZu, verlaufAus, vorschlagen, type Thema } from '../vorschlag'
import { notizFuer, titelFuer } from './bereinigen'
import type { BankDatei } from './sparkasse'

/** sicher: aus deinen früheren Buchungen · wahrscheinlich: Stichwort/Name · pruefen: „Sonstiges“ */
export type Sicherheit = 'sicher' | 'wahrscheinlich' | 'pruefen'
/** neu · doppelt (schon da) · dauerauftrag (vom Dauerauftrag schon eingetragen) · aehnlich (gleicher Betrag, anderer Name) */
export type Status = 'neu' | 'doppelt' | 'dauerauftrag' | 'aehnlich'

export interface Posten {
  nr: number
  buchung: Buchung
  status: Status
  sicherheit: Sicherheit
  /** wird beim Übernehmen angelegt (nur bei „neu“ und „aehnlich“ wählbar) */
  aktiv: boolean
  hinweis?: string
}

export interface BankVorschau {
  posten: Posten[]
  /** typische Bank-Kategorien, die es noch nicht gibt – werden beim Übernehmen angelegt */
  neueKategorien: Kategorie[]
  /** Kategorien inkl. der neuen (für die Auswahl in der Vorschau) */
  kategorien: Kategorie[]
  von: Zeitpunkt | null
  bis: Zeitpunkt | null
  vorgemerkt: number
  fremdwaehrung: number
  fehlerhafteZeilen: number[]
}

interface Bestand {
  buchungen: Buchung[]
  auftraege: Dauerauftrag[]
  kategorien: Kategorie[]
}

const TAG = 86_400_000

// MARK: - Standard-Kategorien für Bankfälle

/** Themen, die beim Bank-Import vorab als Kategorie angelegt werden (wenn es sie noch nicht gibt) */
export const BANK_STANDARD: readonly string[] = [
  'Bargeld', 'Steuern & Gebühren', 'Nebenkosten', 'Handy & Internet', 'Restaurant', 'Drogerie', 'Zinsen & Dividenden',
]

function themaNamens(name: string): Thema {
  const t = THEMEN.find((x) => x.name === name)
  if (!t) throw new Error(`Thema fehlt: ${name}`)
  return t
}

function gibtEsSchon(kategorien: readonly Kategorie[], th: Thema): boolean {
  return kategorien.some((k) => k.typ === th.typ && themaPasstZu(th, normalisiert(k.name)))
}

/** Neue Kategorie vor „Sonstiges“ des Typs einsortieren */
function einsortieren(liste: Kategorie[], k: Kategorie): Kategorie[] {
  const i = liste.findIndex((x) => x.typ === k.typ && x.name === FALLBACK)
  if (i < 0) return [...liste, k]
  return [...liste.slice(0, i), k, ...liste.slice(i)]
}

export function bankStandardErgaenzen(kategorien: readonly Kategorie[]): { liste: Kategorie[]; neu: Kategorie[] } {
  let liste = [...kategorien]
  const neu: Kategorie[] = []
  for (const name of BANK_STANDARD) {
    const th = themaNamens(name)
    if (gibtEsSchon(liste, th)) continue
    const k: Kategorie = { id: neueKennung(), name: th.name, typ: th.typ, symbol: th.symbol, farbe: freieFarbe(liste, th.typ) }
    liste = einsortieren(liste, k)
    neu.push(k)
  }
  return { liste, neu }
}

// MARK: - Kategorie

/** Buchungstext der Bank → Thema */
const BUCHUNGSTEXT: [RegExp, string][] = [
  [/bargeld|geldautomat|auszahlung/i, 'Bargeld'],
  [/entgelt|abschluss|kontof|geb[üu]hr/i, 'Steuern & Gebühren'],
  [/zins/i, 'Zinsen & Dividenden'],
  [/lohn|gehalt|bez[üu]ge/i, 'Gehalt'],
  [/rente/i, 'Rente'],
]

function vorhandeneZuThema(kategorien: readonly Kategorie[], name: string, typ: BuchungsTyp): string | null {
  const th = THEMEN.find((x) => x.name === name && x.typ === typ)
  if (!th) return null
  return kategorien.find((k) => k.typ === typ && k.name !== FALLBACK && themaPasstZu(th, normalisiert(k.name)))?.name ?? null
}

export function kategorieFuer(
  titel: string,
  notiz: string,
  buchungstext: string,
  typ: BuchungsTyp,
  verlauf: ReturnType<typeof verlaufAus>,
  kategorien: readonly Kategorie[],
): { kategorie: string; sicherheit: Sicherheit } {
  // 1. Bezeichnung (früheres Verhalten, Kategoriename, Händler-Stichwörter)
  const a = vorschlagen(titel, typ, verlauf, kategorien)
  if (a?.art === 'vorhanden') return { kategorie: a.name, sicherheit: a.grund === 'verlauf' ? 'sicher' : 'wahrscheinlich' }
  // 2. Buchungstext der Bank (Gehalt, Abschluss, Geldautomat …)
  for (const [muster, thema] of BUCHUNGSTEXT) {
    if (!muster.test(buchungstext)) continue
    const k = vorhandeneZuThema(kategorien, thema, typ)
    if (k) return { kategorie: k, sicherheit: 'wahrscheinlich' }
  }
  // 3. Kerninhalt des Verwendungszwecks
  if (notiz !== '') {
    const b = vorschlagen(notiz, typ, verlauf, kategorien)
    if (b?.art === 'vorhanden') return { kategorie: b.name, sicherheit: 'wahrscheinlich' }
  }
  return { kategorie: FALLBACK, sicherheit: 'pruefen' }
}

// MARK: - Vorschau

const schluessel = (b: Pick<Buchung, 'datum' | 'typ' | 'betrag' | 'titel'>) =>
  `${tagesAnfang(b.datum)}|${b.typ}|${b.betrag}|${normalisiert(b.titel)}`

const datumKurz = (t: Zeitpunkt) => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })

export function bankVorschau(datei: BankDatei, bestand: Bestand, jetzt: Zeitpunkt = Date.now()): BankVorschau {
  const { liste: kategorien, neu: neueKategorien } = bankStandardErgaenzen(bestand.kategorien)
  const verlauf = verlaufAus(bestand.buchungen, jetzt)

  // Vorhandene Buchungen zum Abgleich
  const vorhanden = new Map<string, Buchung[]>()
  for (const b of bestand.buchungen) {
    const k = schluessel(b)
    vorhanden.set(k, [...(vorhanden.get(k) ?? []), b])
  }
  const ausAuftraegen = bestand.buchungen.filter((b) => b.dauerauftragID !== null)
  const vergeben = new Set<string>()
  const auftragName = new Map(bestand.auftraege.map((a) => [a.kennung, anzeigeTitel(a)]))

  const posten: Posten[] = datei.umsaetze
    .slice()
    .sort((a, b) => a.datum - b.datum)
    .map((u, nr) => {
      const typ: BuchungsTyp = u.betrag < 0 ? 'Ausgabe' : 'Einnahme'
      const titel = titelFuer(u)
      const notiz = notizFuer(u.zweck, titel)
      const { kategorie, sicherheit } = kategorieFuer(titel, notiz, u.buchungstext, typ, verlauf, kategorien)
      const buchung: Buchung = {
        kennung: neueKennung(), titel, betrag: Math.abs(u.betrag), datum: tagesAnfang(u.datum), typ, kategorie, notiz,
        wiederkehrend: false, dauerauftragID: null,
      }

      // 1. Genau diese Buchung gibt es schon (z. B. vom letzten Import)
      const gleich = (vorhanden.get(schluessel(buchung)) ?? []).find((b) => !vergeben.has(b.kennung))
      if (gleich) {
        vergeben.add(gleich.kennung)
        return { nr, buchung, status: 'doppelt', sicherheit, aktiv: false, hinweis: 'Schon vorhanden' }
      }

      // 2. Vom Dauerauftrag schon eingetragen: gleicher Typ und Betrag, höchstens ±5 Tage
      const treffer = ausAuftraegen
        .filter((b) => !vergeben.has(b.kennung) && b.typ === typ && b.betrag === buchung.betrag
          && Math.abs(tagesAnfang(b.datum) - buchung.datum) <= 5 * TAG)
        .sort((x, y) => Math.abs(x.datum - buchung.datum) - Math.abs(y.datum - buchung.datum))[0]
      if (treffer) {
        vergeben.add(treffer.kennung)
        const name = auftragName.get(treffer.dauerauftragID!) ?? anzeigeTitel(treffer)
        return { nr, buchung, status: 'dauerauftrag', sicherheit, aktiv: false, hinweis: `Gehört zum Dauerauftrag „${name}“` }
      }

      // 3. Gleicher Betrag am selben oder nächsten Tag, aber anderer Name – vielleicht von Hand eingetragen
      const aehnlich = bestand.buchungen.find((b) => !vergeben.has(b.kennung) && b.typ === typ && b.betrag === buchung.betrag
        && Math.abs(tagesAnfang(b.datum) - buchung.datum) <= TAG)
      if (aehnlich) {
        vergeben.add(aehnlich.kennung)
        return {
          nr, buchung, status: 'aehnlich', sicherheit, aktiv: false,
          hinweis: `Vielleicht schon eingetragen: „${anzeigeTitel(aehnlich)}“ am ${datumKurz(aehnlich.datum)}`,
        }
      }

      return { nr, buchung, status: 'neu', sicherheit, aktiv: true }
    })

  const daten = datei.umsaetze.map((u) => u.datum)
  return {
    posten,
    neueKategorien,
    kategorien,
    von: daten.length ? Math.min(...daten) : null,
    bis: daten.length ? Math.max(...daten) : null,
    vorgemerkt: datei.vorgemerkt,
    fremdwaehrung: datei.fremdwaehrung,
    fehlerhafteZeilen: datei.fehlerhafteZeilen,
  }
}

// MARK: - Übernehmen

/**
 * Neue Buchungen und Kategorien: alle aktiven Posten. Neue Standard-Kategorien werden nur angelegt,
 * wenn mindestens eine übernommene Buchung sie benutzt – oder `alleStandard` gesetzt ist.
 */
export function bankUebernehmen(
  bestand: Bestand,
  vorschau: BankVorschau,
  posten: readonly Posten[],
  alleStandard = true,
): { buchungen: Buchung[]; kategorien: Kategorie[]; neueBuchungen: number; neueKategorien: number } {
  const aktiv = posten.filter((p) => p.aktiv)
  const benutzt = new Set(aktiv.map((p) => `${p.buchung.typ}|${p.buchung.kategorie}`))
  let kategorien = [...bestand.kategorien]
  let neueKategorien = 0
  for (const k of vorschau.neueKategorien) {
    if (!alleStandard && !benutzt.has(`${k.typ}|${k.name}`)) continue
    if (kategorien.some((x) => x.typ === k.typ && x.name.toLowerCase() === k.name.toLowerCase())) continue
    kategorien = einsortieren(kategorien, k)
    neueKategorien++
  }
  const neu = aktiv.map((p) => ({ ...p.buchung, kennung: neueKennung() }))
  return { buchungen: [...bestand.buchungen, ...neu], kategorien, neueBuchungen: neu.length, neueKategorien }
}
