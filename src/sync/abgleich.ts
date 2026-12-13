/**
 * Zusammenführen zweier Datenstände (eigenes Gerät ↔ Sync-Datei).
 * 1:1-Port von `Abgleich` aus Synchronisierung.swift, ergänzt um Vorlagen.
 *
 * Regeln:
 * - Drei-Wege-Abgleich je Eintrag mit der `basis` (Stand beim letzten Abgleich).
 * - Fehlt ein Eintrag nur auf einer Seite, bleibt er erhalten – gelöscht wird nur mit Grabstein.
 * - Grabstein + seit der Basis geänderte Version → Änderung bleibt („wiederbelebt“).
 * - `gebuchtBis` von Daueraufträgen wird nie zurückgedreht.
 * - Gleichnamige Kategorien werden zusammengefasst; die kleinere Kennung gewinnt auf allen Geräten.
 */
import { EINTRAG_ARTEN, type Eintrag, type EintragArt } from '../daten/arten'
import type { Buchung, Dauerauftrag, Kategorie, Zeitpunkt } from '../daten/modelle'
import { tagesAnfang } from '../logik/datum'

/** Datenstand des Abgleichs: Einträge je Art als Wörterbuch (Kennung → Eintrag), Kategorien als Liste */
export type SyncDaten = { [A in EintragArt]: Record<string, Eintrag<A>> } & {
  kategorien: Kategorie[]
  /** Grabsteine: Kennung → Zeitpunkt der Löschung */
  geloescht: Record<string, Zeitpunkt>
}

/**
 * Version des Inhalts der Sync-Datei (steht als `schema` in der Datei).
 * 1 = ohne Feld (bis Dez. 2026), 2 = mit Feld; ändert sich nur, wenn ältere Apps die Datei nicht mehr richtig lesen könnten.
 */
export const SCHEMA = 2

export class SchemaFehler extends Error {
  constructor() {
    super('Die Daten stammen von einer neueren Version der App. Bitte die Seite neu laden, damit nichts verloren geht.')
    this.name = 'SchemaFehler'
  }
}

export function leererStand(): SyncDaten {
  const d = { kategorien: [], geloescht: {} } as unknown as Record<string, unknown>
  for (const art of EINTRAG_ARTEN) d[art] = {}
  return d as SyncDaten
}

const istWoerterbuch = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

/**
 * Datenstand aus fremder Quelle (Sync-Datei, gespeicherte Basis, ältere Version) einlesen:
 * fehlende Arten werden leer ergänzt, unbekannte Felder fallen weg.
 * Stammt der Stand von einer neueren App-Version, wird nichts übernommen (SchemaFehler).
 */
export function datenAuffuellen(roh: unknown): SyncDaten {
  const o = istWoerterbuch(roh) ? roh : {}
  if (typeof o.schema === 'number' && o.schema > SCHEMA) throw new SchemaFehler()
  const d = leererStand() as unknown as Record<string, unknown>
  for (const art of EINTRAG_ARTEN) if (istWoerterbuch(o[art])) d[art] = o[art]
  if (Array.isArray(o.kategorien)) d.kategorien = o.kategorien
  if (istWoerterbuch(o.geloescht)) d.geloescht = o.geloescht
  return d as SyncDaten
}

/** Inhalt für die Sync-Datei (mit Schema-Version) */
export function fuerDatei(d: SyncDaten): SyncDaten & { schema: number } {
  return { ...d, schema: SCHEMA }
}

/** Grabsteine, die älter sind, werden aufgeräumt */
export const GRABSTEIN_AUFBEWAHRUNG = 365 * 86_400_000

/** Alle Kennungen, die im Bestand vorkommen */
export function kennungen(d: SyncDaten): Set<string> {
  return new Set([...EINTRAG_ARTEN.flatMap((art) => Object.keys(d[art])), ...d.kategorien.map((k) => k.id)])
}

/** Inhaltlicher Vergleich unabhängig von der Reihenfolge der Felder */
export function gleich(a: unknown, b: unknown): boolean {
  return stabil(a) === stabil(b)
}

function stabil(x: unknown): string {
  if (x === null || typeof x !== 'object') return JSON.stringify(x) ?? 'undefined'
  if (Array.isArray(x)) return `[${x.map(stabil).join(',')}]`
  const o = x as Record<string, unknown>
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stabil(o[k])}`).join(',')}}`
}

/**
 * Drei-Wege-Abgleich je Eintrag.
 * Beide Seiten haben unterschiedlich geändert → `beideGeaendert` entscheidet (hier: lokal gewinnt).
 */
export function eintraegeZusammenfuehren<T>(
  basis: Record<string, T>,
  lokal: Record<string, T>,
  datei: Record<string, T>,
  geloescht: Record<string, Zeitpunkt>,
  beideGeaendert: (l: T, d: T) => T = (l) => l,
): { ergebnis: Record<string, T>; wiederbelebt: Set<string> } {
  const ergebnis: Record<string, T> = {}
  const wiederbelebt = new Set<string>()
  for (const k of new Set([...Object.keys(lokal), ...Object.keys(datei)])) {
    const b = basis[k]
    const l = lokal[k], d = datei[k]
    let kandidat: T
    if (l !== undefined && d !== undefined) {
      if (gleich(l, d) || (b !== undefined && gleich(d, b))) kandidat = l
      else if (b !== undefined && gleich(l, b)) kandidat = d
      else kandidat = beideGeaendert(l, d)
    } else if (l !== undefined) {
      kandidat = l
    } else if (d !== undefined) {
      kandidat = d
    } else {
      continue
    }
    if (geloescht[k] !== undefined) {
      // Gelöscht – außer die verbleibende Version wurde seit dem letzten Abgleich geändert
      if (b !== undefined && !gleich(kandidat, b)) {
        ergebnis[k] = kandidat
        wiederbelebt.add(k)
      }
    } else {
      ergebnis[k] = kandidat
    }
  }
  return { ergebnis, wiederbelebt }
}

/**
 * Führt den eigenen Stand mit dem Dateistand zusammen.
 * - basis: Stand beim letzten Abgleich (null = allererster Abgleich mit dieser Datei)
 * - lokaleLoeschungen: true = was seit der Basis lokal verschwunden ist, hat der Nutzer gelöscht
 *   (false beim Zusammenführen zweier Dateiversionen bzw. beim Wiederherstellen einer Sicherung)
 */
export function zusammenfuehren(
  basis: SyncDaten | null,
  lokalEingang: SyncDaten,
  datei: SyncDaten,
  lokaleLoeschungen = true,
  jetzt: Zeitpunkt = Date.now(),
): SyncDaten {
  const lokal = basis === null ? gleicheZuordnen(lokalEingang, datei) : lokalEingang
  const b = basis ?? leererStand()

  // Grabsteine aus Datei und eigener Seite – bewusst NICHT aus der Basis (siehe Swift-Kommentar:
  // ein vom anderen Gerät wiederbelebter Eintrag würde sonst erneut gelöscht).
  const geloescht: Record<string, Zeitpunkt> = { ...datei.geloescht }
  for (const [k, d] of Object.entries(lokal.geloescht)) geloescht[k] = Math.max(geloescht[k] ?? d, d)
  if (lokaleLoeschungen) {
    const jetztDa = kennungen(lokal)
    for (const k of kennungen(b)) if (!jetztDa.has(k) && geloescht[k] === undefined) geloescht[k] = jetzt
  }

  const wiederbelebt = new Set<string>()
  const ergebnis = leererStand()
  const ziel = ergebnis as unknown as Record<EintragArt, Record<string, unknown>>
  for (const art of EINTRAG_ARTEN) {
    const r = eintraegeZusammenfuehren<unknown>(b[art], lokal[art], datei[art], geloescht)
    ziel[art] = r.ergebnis
    r.wiederbelebt.forEach((k) => wiederbelebt.add(k))
  }

  // „Eingetragen bis“ nie zurückdrehen – sonst würde ein Gerät schon eingetragene Termine erneut buchen
  for (const [k, a] of Object.entries(ergebnis.auftraege)) {
    const daten = [a.gebuchtBis, lokal.auftraege[k]?.gebuchtBis, datei.auftraege[k]?.gebuchtBis]
      .filter((x): x is number => x !== null && x !== undefined)
    ergebnis.auftraege[k] = { ...a, gebuchtBis: daten.length ? Math.max(...daten) : null }
  }

  const kat = kategorienZusammenfuehren(b.kategorien, lokal.kategorien, datei.kategorien, geloescht)
  kat.wiederbelebt.forEach((k) => wiederbelebt.add(k))
  for (const k of kat.zusammengefasst) geloescht[k] = geloescht[k] ?? jetzt
  ergebnis.kategorien = kat.liste

  // Grabsteine aufräumen: wiederbelebte, noch vorhandene und sehr alte entfernen
  const vorhanden = kennungen(ergebnis)
  const grenze = jetzt - GRABSTEIN_AUFBEWAHRUNG
  for (const [k, d] of Object.entries(geloescht)) {
    if (!wiederbelebt.has(k) && !vorhanden.has(k) && d > grenze) ergebnis.geloescht[k] = d
  }
  return ergebnis
}

/**
 * Allererster Abgleich: gleiche Einträge (z. B. vorher per CSV übertragen) werden am Inhalt erkannt
 * und bekommen die Kennung aus der Datei – so entstehen keine Duplikate.
 */
function gleicheZuordnen(lokal: SyncDaten, datei: SyncDaten): SyncDaten {
  const auftraege = { ...lokal.auftraege }
  const umbenannt: Record<string, string> = {}
  const freieAuftraege = new Map<string, string[]>()
  for (const [k, a] of Object.entries(datei.auftraege)) {
    if (lokal.auftraege[k]) continue
    const s = auftragSchluessel(a)
    freieAuftraege.set(s, [...(freieAuftraege.get(s) ?? []), k])
  }
  for (const [k, a] of Object.entries(lokal.auftraege)) {
    if (datei.auftraege[k]) continue
    const neu = freieAuftraege.get(auftragSchluessel(a))?.pop()
    if (!neu) continue
    delete auftraege[k]
    auftraege[neu] = { ...a, kennung: neu }
    umbenannt[k] = neu
  }

  // Buchungen (Verweise auf umbenannte Daueraufträge mitziehen)
  const buchungen: Record<string, Buchung> = {}
  for (const [k, b] of Object.entries(lokal.buchungen)) {
    const id = b.dauerauftragID
    buchungen[k] = id && umbenannt[id] ? { ...b, dauerauftragID: umbenannt[id] } : b
  }
  const freieBuchungen = new Map<string, string[]>()
  for (const [k, b] of Object.entries(datei.buchungen)) {
    if (buchungen[k]) continue
    const s = buchungSchluessel(b)
    freieBuchungen.set(s, [...(freieBuchungen.get(s) ?? []), k])
  }
  for (const [k, b] of Object.entries({ ...buchungen })) {
    if (datei.buchungen[k]) continue
    const neu = freieBuchungen.get(buchungSchluessel(b))?.pop()
    if (!neu) continue
    delete buchungen[k]
    buchungen[neu] = { ...b, kennung: neu }
  }
  return { ...lokal, auftraege, buchungen }
}

function buchungSchluessel(b: Buchung): string {
  return `${tagesAnfang(b.datum)}|${b.typ}|${b.betrag}|${b.titel.toLowerCase()}`
}

function auftragSchluessel(a: Dauerauftrag): string {
  return `${tagesAnfang(a.start)}|${a.typ}|${a.betrag}|${a.titel.toLowerCase()}|${a.intervall}|${a.einheit}`
}

/**
 * Kategorien: Einträge wie oben abgleichen, Reihenfolge von der Seite, die sie geändert hat.
 * Gleichnamige (gleicher Typ) werden zusammengefasst – Gewinner ist die kleinere Kennung.
 */
function kategorienZusammenfuehren(
  basis: Kategorie[],
  lokal: Kategorie[],
  datei: Kategorie[],
  geloescht: Record<string, Zeitpunkt>,
): { liste: Kategorie[]; wiederbelebt: Set<string>; zusammengefasst: Set<string> } {
  const woerterbuch = (l: Kategorie[]) => {
    const w: Record<string, Kategorie> = {}
    for (const k of l) if (!w[k.id]) w[k.id] = k
    return w
  }
  const zusammen = eintraegeZusammenfuehren(woerterbuch(basis), woerterbuch(lokal), woerterbuch(datei), geloescht)
  const schluessel = (k: Kategorie) => `${k.typ}|${k.name.toLowerCase()}`

  const gewinner = new Map<string, string>()
  for (const [id, k] of Object.entries(zusammen.ergebnis)) {
    const bisher = gewinner.get(schluessel(k))
    if (bisher !== undefined && bisher < id) continue
    gewinner.set(schluessel(k), id)
  }
  const behalten = new Set(gewinner.values())
  const zusammengefasst = new Set(Object.keys(zusammen.ergebnis).filter((id) => !behalten.has(id)))

  const lokalGeaendert = basis.length === 0 || lokal.map((k) => k.id).join() !== basis.map((k) => k.id).join()
  const [erste, zweite] = lokalGeaendert ? [lokal, datei] : [datei, lokal]
  const liste: Kategorie[] = []
  const gesehen = new Set<string>()
  for (const k of [...erste, ...zweite]) {
    if (gesehen.has(k.id)) continue
    gesehen.add(k.id)
    const e = zusammen.ergebnis[k.id]
    const ziel = e ? (gewinner.get(schluessel(e)) ?? k.id) : k.id
    const eintrag = zusammen.ergebnis[ziel]
    if (!eintrag || liste.some((x) => x.id === ziel)) continue
    liste.push(eintrag)
  }
  return {
    liste: [...liste.filter((k) => k.typ === 'Ausgabe'), ...liste.filter((k) => k.typ === 'Einnahme')],
    wiederbelebt: zusammen.wiederbelebt,
    zusammengefasst,
  }
}
