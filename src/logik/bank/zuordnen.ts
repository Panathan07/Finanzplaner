/**
 * Bankumsätze → Vorschau für den Import: bereinigte Buchung, automatische Kategorie (nur Kategorien
 * der App, typische Bank-Kategorien werden vorab angelegt), doppelte Buchungen und Buchungen aus
 * Daueraufträgen erkennen.
 */
import { anzeigeTitel, FALLBACK, neueKennung, type Buchung, type BuchungsTyp, type Dauerauftrag, type Einheit, type Kategorie, type Zeitpunkt } from '../../daten/modelle'
import type { Cent } from '../geld'
import { tagesAnfang } from '../datum'
import { termine } from '../planer'
import { freieFarbe } from '../kategorien'
import { normalisiert, THEMEN, themaPasstZu, verlaufAus, vorschlagen, type Thema } from '../vorschlag'
import { notizFuer, titelFuer } from './bereinigen'
import type { BankDatei } from './sparkasse'

/** sicher: aus deinen früheren Buchungen · wahrscheinlich: Stichwort/Name · pruefen: „Sonstiges“ */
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
  /** vorhandene Daueraufträge (zum Zuordnen) */
  auftraege: Dauerauftrag[]
  /** vorhandene Buchungen aus Daueraufträgen, die noch keinem Umsatz zugeordnet sind */
  auftragsBuchungen: Buchung[]
}

interface Bestand {
  buchungen: Buchung[]
  auftraege: Dauerauftrag[]
  kategorien: Kategorie[]
}

const TAG = 86_400_000
/** Betragsabweichung, die bei kleinen Beträgen immer noch als „derselbe Dauerauftrag“ gilt (40 €) */
const MAX_ABWEICHUNG = 4000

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

/**
 * Zeitfenster für die automatische Erkennung: ein halber Abstand des Dauerauftrags, höchstens ein halber Monat
 * (15 Tage). Bei wöchentlichen Aufträgen bleibt es bei wenigen Tagen.
 */
function fenster(a: Pick<Dauerauftrag, 'intervall' | 'einheit'> | undefined): number {
  return a ? Math.min(15 * TAG, spielraum(a)) : 5 * TAG
}

const euroKurz = (c: Cent) => `${(c / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`

/** Wörter ab 3 Buchstaben (normalisiert) */
const woerter = (t: string) => new Set(normalisiert(t).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3))

/**
 * Gehört der Bankumsatz (trotz anderem Betrag) zur Buchung des Dauerauftrags? Der Betrag darf
 * höchstens um die Hälfte (oder um bis zu 40 €) abweichen, und Kategorie oder Name müssen passen – oder derselbe Name
 * wurde früher schon diesem Dauerauftrag zugeordnet.
 */
function passtZumAuftrag(geplant: Buchung, bank: Buchung, alle: readonly Buchung[]): boolean {
  const verhaeltnis = bank.betrag / Math.max(geplant.betrag, 1)
  const imRahmen = (verhaeltnis >= 0.5 && verhaeltnis <= 2) || Math.abs(bank.betrag - geplant.betrag) <= MAX_ABWEICHUNG
  if (!imRahmen) return false
  if (geplant.kategorie === bank.kategorie && bank.kategorie !== FALLBACK) return true
  const a = woerter(geplant.titel)
  for (const w of woerter(bank.titel)) if (a.has(w)) return true
  const name = normalisiert(bank.titel)
  return alle.some((b) => b.dauerauftragID === geplant.dauerauftragID && normalisiert(b.titel) === name)
}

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
  const auftraegeNach = new Map(bestand.auftraege.map((a) => [a.kennung, a]))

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
        return { nr, buchung, status: 'doppelt', sicherheit, aktiv: false, hinweis: 'Schon vorhanden', bezug: null, neuerAuftrag: null }
      }

      // 2. Vom Dauerauftrag schon eingetragen: gleicher Typ und Betrag, bis ±5 Tage –
      //    oder bis zu einem halben Monat, wenn Name oder Kategorie zum Auftrag passen (Abbuchung ein paar Tage später)
      const abstand = (b: Buchung) => Math.abs(tagesAnfang(b.datum) - buchung.datum)
      const naheGenug = (b: Buchung) => abstand(b) <= 5 * TAG
        || (abstand(b) <= fenster(auftraegeNach.get(b.dauerauftragID!)) && passtZumAuftrag(b, buchung, bestand.buchungen))
      const naechster = (liste: Buchung[]) => liste.sort((x, y) => abstand(x) - abstand(y))[0]
      const treffer = naechster(ausAuftraegen.filter((b) => !vergeben.has(b.kennung) && b.typ === typ && b.betrag === buchung.betrag && naheGenug(b)))
      if (treffer) {
        vergeben.add(treffer.kennung)
        const name = auftragName.get(treffer.dauerauftragID!) ?? anzeigeTitel(treffer)
        return { nr, buchung, status: 'dauerauftrag', sicherheit, aktiv: false, hinweis: `Gehört zum Dauerauftrag „${name}“`, bezug: null, neuerAuftrag: null }
      }

      // 3. Passt zu einem Dauerauftrag, nur der Betrag ist anders (Preiserhöhung, neue Miete …) – gleiches Zeitfenster
      const anders = naechster(ausAuftraegen.filter((b) => !vergeben.has(b.kennung) && b.typ === typ && b.betrag !== buchung.betrag
        && abstand(b) <= Math.max(5 * TAG, fenster(auftraegeNach.get(b.dauerauftragID!)))
        && passtZumAuftrag(b, buchung, bestand.buchungen)))
      const auftrag = anders && bestand.auftraege.find((a) => a.kennung === anders.dauerauftragID)
      if (anders && auftrag) {
        vergeben.add(anders.kennung)
        return {
          nr, buchung: { ...buchung, kategorie: auftrag.kategorie }, status: 'betrag', sicherheit: 'sicher', aktiv: true,
          hinweis: `Eingetragen waren ${euroKurz(anders.betrag)} am ${datumKurz(anders.datum)}`,
          bezug: { kennung: auftrag.kennung, titel: anzeigeTitel(auftrag), ersetzt: anders.kennung, betragAlt: auftrag.betrag, anpassen: true, automatisch: true },
          neuerAuftrag: null,
        }
      }

      // 4. Gleicher Betrag am selben oder nächsten Tag, aber anderer Name – vielleicht von Hand eingetragen
      const aehnlich = bestand.buchungen.find((b) => !vergeben.has(b.kennung) && b.typ === typ && b.betrag === buchung.betrag
        && Math.abs(tagesAnfang(b.datum) - buchung.datum) <= TAG)
      if (aehnlich) {
        vergeben.add(aehnlich.kennung)
        return {
          nr, buchung, status: 'aehnlich', sicherheit, aktiv: false,
          hinweis: `Vielleicht schon eingetragen: „${anzeigeTitel(aehnlich)}“ am ${datumKurz(aehnlich.datum)}`,
          bezug: null, neuerAuftrag: null,
        }
      }

      return { nr, buchung, status: 'neu', sicherheit, aktiv: true, bezug: null, neuerAuftrag: null }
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
    auftraege: bestand.auftraege,
    auftragsBuchungen: ausAuftraegen.filter((b) => !vergeben.has(b.kennung)),
  }
}

// MARK: - Dauerauftrag zuordnen / anlegen

/** Wie weit die Buchung eines Dauerauftrags vom Bankdatum entfernt sein darf: ein halber Abstand, mindestens 3 Tage */
function spielraum(a: Pick<Dauerauftrag, 'intervall' | 'einheit'>): number {
  const tage = { tage: 1, wochen: 7, monate: 30, jahre: 365 }[a.einheit] * Math.max(a.intervall, 1)
  return Math.max(3, Math.floor(tage / 2)) * TAG
}

/** Daueraufträge, zu denen der Posten von Hand zugeordnet werden kann (gleicher Typ und gleiche Kategorie) */
export function passendeAuftraege(vorschau: BankVorschau, p: Posten): Dauerauftrag[] {
  if (p.status !== 'neu' && p.status !== 'aehnlich' && !(p.bezug && !p.bezug.automatisch)) return []
  return vorschau.auftraege.filter((a) => a.typ === p.buchung.typ && a.kategorie === p.buchung.kategorie)
}

/**
 * Posten von Hand einem Dauerauftrag zuordnen (oder mit `null` lösen). Liegt eine noch nicht zugeordnete
 * Buchung dieses Auftrags in der Nähe, wird sie durch den Bankumsatz ersetzt – sonst kommt er als neue
 * Buchung des Auftrags dazu.
 */
export function auftragZuordnen(vorschau: BankVorschau, posten: readonly Posten[], nr: number, kennung: string | null): Posten[] {
  const belegt = new Set(posten.filter((p) => p.nr !== nr && p.bezug?.ersetzt).map((p) => p.bezug!.ersetzt!))
  return posten.map((p) => {
    if (p.nr !== nr) return p
    if (kennung === null) return { ...p, bezug: null }
    const a = vorschau.auftraege.find((x) => x.kennung === kennung)
    if (!a) return p
    const naechste = vorschau.auftragsBuchungen
      .filter((b) => b.dauerauftragID === kennung && !belegt.has(b.kennung) && Math.abs(b.datum - p.buchung.datum) <= spielraum(a))
      .sort((x, y) => Math.abs(x.datum - p.buchung.datum) - Math.abs(y.datum - p.buchung.datum))[0]
    return {
      ...p,
      aktiv: true,
      sicherheit: 'sicher',
      buchung: { ...p.buchung, kategorie: a.kategorie },
      neuerAuftrag: null,
      bezug: {
        kennung, titel: anzeigeTitel(a), ersetzt: naechste?.kennung ?? null, betragAlt: a.betrag,
        // nur vorausgewählt, wenn der Umsatz einen Termin ersetzt (eine Nachzahlung o. Ä. ändert den Auftrag nicht)
        anpassen: naechste !== undefined && a.betrag !== p.buchung.betrag, automatisch: false,
      },
    }
  })
}

/** Kategorien für Abos (Streaming, Mitgliedschaften …) */
export function istAboKategorie(name: string): boolean {
  return /\babo|abonnement|streaming|mitgliedschaft/.test(normalisiert(name))
}

/** Für ein Abo ohne Dauerauftrag lässt sich ein neuer Dauerauftrag anlegen */
export function aboMoeglich(vorschau: BankVorschau, p: Posten): boolean {
  if (p.bezug || (p.status !== 'neu' && p.status !== 'aehnlich')) return false
  if (!istAboKategorie(p.buchung.kategorie)) return false
  const name = normalisiert(p.buchung.titel)
  return !vorschau.auftraege.some((a) => a.typ === p.buchung.typ && normalisiert(a.titel) === name)
}

/** Rhythmus aus den Abständen der Umsätze schätzen (ohne Anhaltspunkt: monatlich) */
export function rhythmusSchaetzen(daten: readonly Zeitpunkt[]): NeuerAuftrag {
  const sortiert = [...daten].sort((a, b) => a - b)
  const abstaende = sortiert.slice(1).map((d, i) => (d - sortiert[i]) / TAG).filter((t) => t > 0).sort((a, b) => a - b)
  if (abstaende.length === 0) return { intervall: 1, einheit: 'monate' }
  const t = abstaende[Math.floor(abstaende.length / 2)]
  if (t <= 10) return { intervall: 1, einheit: 'wochen' }
  if (t <= 20) return { intervall: 2, einheit: 'wochen' }
  if (t <= 45) return { intervall: 1, einheit: 'monate' }
  if (t <= 120) return { intervall: 3, einheit: 'monate' }
  if (t <= 240) return { intervall: 6, einheit: 'monate' }
  return { intervall: 1, einheit: 'jahre' }
}

/** Gleicher Name und Typ (für Änderungen, die für alle Umsätze eines Händlers gelten) */
export function gleicheArt(a: Posten, b: Posten): boolean {
  return a.buchung.typ === b.buchung.typ && normalisiert(a.buchung.titel) === normalisiert(b.buchung.titel)
}

/** Neuen Dauerauftrag für diesen Posten und alle gleichnamigen ein- (Rhythmus) oder ausschalten (null) */
export function neuenAuftragSetzen(vorschau: BankVorschau, posten: readonly Posten[], nr: number, rhythmus: NeuerAuftrag | 'schaetzen' | null): Posten[] {
  const ziel = posten.find((p) => p.nr === nr)
  if (!ziel) return [...posten]
  const gruppe = posten.filter((p) => gleicheArt(p, ziel) && (p.nr === nr || aboMoeglich(vorschau, p)))
  const r = rhythmus === 'schaetzen' ? rhythmusSchaetzen(gruppe.map((p) => p.buchung.datum)) : rhythmus
  const nrn = new Set(gruppe.map((p) => p.nr))
  return posten.map((p) => (nrn.has(p.nr) ? { ...p, neuerAuftrag: r, aktiv: r ? true : p.aktiv } : p))
}

// MARK: - Übernehmen

export interface BankErgebnis {
  buchungen: Buchung[]
  kategorien: Kategorie[]
  auftraege: Dauerauftrag[]
  neueBuchungen: number
  /** Buchungen aus Daueraufträgen, die durch den Bankumsatz ersetzt wurden */
  ersetzteBuchungen: number
  neueKategorien: number
  /** Daueraufträge mit neuem Betrag */
  angepassteAuftraege: number
  neueAuftraege: number
}

/**
 * Übernimmt alle aktiven Posten:
 * - ohne Bezug → neue Buchung
 * - mit Bezug → ersetzt die Buchung des Dauerauftrags (Betrag/Datum der Bank) bzw. kommt als Buchung des Auftrags dazu;
 *   mit „anpassen“ bekommt der Dauerauftrag den Betrag des neuesten Umsatzes, ebenso seine späteren Buchungen mit altem Betrag
 * - mit neuem Auftrag → ein Dauerauftrag je Name (Start = erster Umsatz, eingetragen bis zum letzten)
 * Neue Standard-Kategorien werden nur angelegt, wenn eine übernommene Buchung sie benutzt – oder `alleStandard` gesetzt ist.
 */
export function bankUebernehmen(
  bestand: Bestand,
  vorschau: BankVorschau,
  posten: readonly Posten[],
  alleStandard = true,
  jetzt: Zeitpunkt = Date.now(),
): BankErgebnis {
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

  const buchungen = new Map(bestand.buchungen.map((b) => [b.kennung, b]))
  const auftraege = new Map(bestand.auftraege.map((a) => [a.kennung, a]))
  let neueBuchungen = 0, ersetzteBuchungen = 0, angepassteAuftraege = 0, neueAuftraege = 0
  const neuerBetrag = new Map<string, Posten>()   // Auftrag → neuester Posten mit „anpassen“
  const neueGruppen = new Map<string, Posten[]>()

  for (const p of aktiv) {
    const b = p.buchung
    if (p.bezug) {
      const alt = p.bezug.ersetzt ? buchungen.get(p.bezug.ersetzt) : undefined
      if (alt) {
        buchungen.set(alt.kennung, { ...alt, betrag: b.betrag, datum: b.datum, notiz: alt.notiz || b.notiz })
        ersetzteBuchungen++
      } else {
        const k = neueKennung()
        buchungen.set(k, { ...b, kennung: k, dauerauftragID: p.bezug.kennung })
        neueBuchungen++
      }
      if (p.bezug.anpassen && b.betrag !== p.bezug.betragAlt) {
        const vorher = neuerBetrag.get(p.bezug.kennung)
        if (!vorher || vorher.buchung.datum <= b.datum) neuerBetrag.set(p.bezug.kennung, p)
      }
    } else if (p.neuerAuftrag) {
      const s = `${b.typ}|${normalisiert(b.titel)}`
      neueGruppen.set(s, [...(neueGruppen.get(s) ?? []), p])
    } else {
      const k = neueKennung()
      buchungen.set(k, { ...b, kennung: k })
      neueBuchungen++
    }
  }

  // Neuer Betrag für Daueraufträge – auch spätere, schon eingetragene Termine mit dem alten Betrag
  const ersetzt = new Set(aktiv.map((p) => p.bezug?.ersetzt).filter((k): k is string => !!k))
  for (const [kennung, p] of neuerBetrag) {
    const a = auftraege.get(kennung)
    if (!a) continue
    auftraege.set(kennung, { ...a, betrag: p.buchung.betrag })
    angepassteAuftraege++
    for (const b of buchungen.values()) {
      if (b.dauerauftragID === kennung && b.datum > p.buchung.datum && b.betrag === a.betrag && !ersetzt.has(b.kennung)) {
        buchungen.set(b.kennung, { ...b, betrag: p.buchung.betrag })
      }
    }
  }

  // Neue Daueraufträge (z. B. Abos)
  for (const gruppe of neueGruppen.values()) {
    const sortiert = [...gruppe].sort((x, y) => x.buchung.datum - y.buchung.datum)
    const erster = sortiert[0].buchung, letzter = sortiert[sortiert.length - 1]
    const r = letzter.neuerAuftrag!
    const a: Dauerauftrag = {
      kennung: neueKennung(), titel: letzter.buchung.titel, betrag: letzter.buchung.betrag, typ: erster.typ,
      kategorie: letzter.buchung.kategorie, notiz: '', start: erster.datum, intervall: Math.max(1, r.intervall), einheit: r.einheit,
      endeArt: 'nie', ende: erster.datum, anzahl: 12, pausiert: false, gebuchtBis: null, erstelltAm: jetzt,
    }
    // Eingetragen bis zum Termin des letzten Umsatzes (Bankdatum kann ein paar Tage abweichen)
    a.gebuchtBis = termine(a, null, letzter.buchung.datum + spielraum(a)).at(-1) ?? letzter.buchung.datum
    auftraege.set(a.kennung, a)
    neueAuftraege++
    for (const p of sortiert) {
      const k = neueKennung()
      buchungen.set(k, { ...p.buchung, kennung: k, dauerauftragID: a.kennung })
      neueBuchungen++
    }
  }

  return {
    buchungen: [...buchungen.values()], kategorien, auftraege: [...auftraege.values()],
    neueBuchungen, ersetzteBuchungen, neueKategorien, angepassteAuftraege, neueAuftraege,
  }
}
