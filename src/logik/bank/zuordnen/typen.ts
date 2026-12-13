/** Bank-Import: Typen der Vorschau und Standard-Kategorien für Bankfälle */
import {
  FALLBACK, GIROKONTO, neueKennung, type Buchung, type BuchungsTyp, type Dauerauftrag, type Einheit, type Kategorie,
  type Konto, type Wertpapier, type Zeitpunkt,
} from '../../../daten/modelle'
import type { Cent } from '../../geld'
import { freieFarbe } from '../../kategorien'
import { normalisiert, THEMEN, themaPasstZu, type Thema } from '../../vorschlag'
import type { Bankumsatz } from '../sparkasse'

export type Sicherheit = 'sicher' | 'wahrscheinlich' | 'pruefen'
/**
 * neu · doppelt (schon da) · dauerauftrag (vom Dauerauftrag schon eingetragen) ·
 * betrag (passt zu einem Dauerauftrag, nur der Betrag ist anders) · aehnlich (gleicher Betrag, anderer Name)
 */
export type Status = 'neu' | 'doppelt' | 'dauerauftrag' | 'betrag' | 'aehnlich'

/** Verbindung eines Bankumsatzes mit einem Dauerauftrag */
export interface AuftragsBezug {
  kennung: string
  /** Name des Dauerauftrags (Anzeige) */
  titel: string
  /** Buchung des Dauerauftrags, die durch den Bankumsatz ersetzt wird (null = als neue Buchung dazu) */
  ersetzt: string | null
  /** bisheriger Betrag des Dauerauftrags */
  betragAlt: Cent
  /** Betrag des Dauerauftrags auf den Bankbetrag ändern */
  anpassen: boolean
  /** vom Import erkannt (sonst von Hand zugeordnet) */
  automatisch: boolean
}

/** Rhythmus für einen neuen Dauerauftrag (z. B. für ein Abo) */
export interface NeuerAuftrag {
  intervall: number
  einheit: Einheit
}

export interface Posten {
  nr: number
  buchung: Buchung
  status: Status
  sicherheit: Sicherheit
  /** wird beim Übernehmen angelegt bzw. angewendet */
  aktiv: boolean
  hinweis?: string
  /** gehört zu diesem Dauerauftrag */
  bezug: AuftragsBezug | null
  /** daraus einen neuen Dauerauftrag anlegen */
  neuerAuftrag: NeuerAuftrag | null
  /** eigenes Konto, auf dem der Umsatz passiert ist (Kennung) */
  konto: string
  /** Typ, Kategorie und Sicherheit als normale Buchung – zum Zurückschalten, wenn keine Umbuchung */
  normal: { typ: BuchungsTyp; kategorie: string; sicherheit: Sicherheit }
  /** warum als Umbuchung erkannt (Anzeige) */
  umbuchungGrund?: string
  /** Nur im Speicher: Kontonummern des eigenen Kontos und der Gegenseite (für die Kontoerkennung, nie gespeichert) */
  nummern: { konto: string; gegen: string }
}

/** Konten für den Import: welches eigene Konto zu einem Umsatz gehört, welche Gegenkonten eigene sind */
export interface KontoKontext {
  /** alle Konten (inkl. der beim Import neu angelegten) */
  konten: Konto[]
  /** Kennung des Kontos, von dem der Umsatz stammt (aus dem Auftragskonto) */
  kontoVon: (u: Bankumsatz) => string
  /** Kontonummer (vereinheitlicht) → Kennung eines eigenen Kontos */
  eigene: ReadonlyMap<string, string>
}

export const NUR_GIRO: KontoKontext = { konten: [], kontoVon: () => GIROKONTO, eigene: new Map() }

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
  inCent: boolean
  /** vorhandene Daueraufträge (zum Zuordnen) */
  auftraege: Dauerauftrag[]
  /** vorhandene Buchungen aus Daueraufträgen, die noch keinem Umsatz zugeordnet sind */
  auftragsBuchungen: Buchung[]
  /** Konten für Umbuchungen */
  konten: Konto[]
}

export interface Bestand {
  buchungen: Buchung[]
  auftraege: Dauerauftrag[]
  kategorien: Kategorie[]
  /** Wertpapiere der Depots – zum Zuordnen von Käufen, Verkäufen und Dividenden */
  wertpapiere?: Wertpapier[]
}

export const TAG = 86_400_000
/** Betragsabweichung, die bei kleinen Beträgen immer noch als „derselbe Dauerauftrag“ gilt (40 €) */
export const MAX_ABWEICHUNG = 4000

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
export function einsortieren(liste: Kategorie[], k: Kategorie): Kategorie[] {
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
