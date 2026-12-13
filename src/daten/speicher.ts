/**
 * Dauerhafter Speicher auf dem Gerät (IndexedDB) – ersetzt SwiftData und UserDefaults.
 *
 * Tabellen: buchungen, auftraege, vorlagen (Schlüssel = kennung) und `werte` für alles Übrige
 * (Kategorien, Basis-Stand des Abgleichs, lokale Sicherungen, Einstellungen …).
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Aenderung, Bestand, Bewertung, Buchung, Dauerauftrag, Kategorie, Konto, Vorlage, Wertpapier } from './modelle'

interface Schema extends DBSchema {
  buchungen: { key: string; value: Buchung; indexes: { datum: number } }
  auftraege: { key: string; value: Dauerauftrag }
  vorlagen: { key: string; value: Vorlage }
  werte: { key: string; value: unknown }
}

export type Tabelle = 'buchungen' | 'auftraege' | 'vorlagen'

export type { Bestand } from './modelle'

const NAME = 'finanzplaner'
let verbindung: Promise<IDBPDatabase<Schema>> | null = null

function db(): Promise<IDBPDatabase<Schema>> {
  verbindung ??= openDB<Schema>(NAME, 1, {
    upgrade(d) {
      const buchungen = d.createObjectStore('buchungen', { keyPath: 'kennung' })
      buchungen.createIndex('datum', 'datum')
      d.createObjectStore('auftraege', { keyPath: 'kennung' })
      d.createObjectStore('vorlagen', { keyPath: 'kennung' })
      d.createObjectStore('werte')
    },
  })
  return verbindung
}

/** Nur für Tests: Verbindung schließen und vergessen */
export async function schliessen(): Promise<void> {
  if (verbindung) (await verbindung).close()
  verbindung = null
}

export async function bestandLaden(): Promise<Bestand> {
  const d = await db()
  const [buchungen, auftraege, vorlagen, kategorien, konten, wertpapiere, bewertungen] = await Promise.all([
    d.getAll('buchungen'),
    d.getAll('auftraege'),
    d.getAll('vorlagen'),
    d.get('werte', 'kategorien') as Promise<Kategorie[] | undefined>,
    d.get('werte', 'konten') as Promise<Konto[] | undefined>,
    d.get('werte', 'wertpapiere') as Promise<Wertpapier[] | undefined>,
    d.get('werte', 'bewertungen') as Promise<Bewertung[] | undefined>,
  ])
  return {
    buchungen, auftraege, vorlagen, kategorien: kategorien ?? [], konten: konten ?? [],
    wertpapiere: wertpapiere ?? [], bewertungen: bewertungen ?? [],
  }
}

/** Einträge anlegen oder ersetzen */
export async function sichern<T extends Tabelle>(tabelle: T, eintraege: Schema[T]['value'][]): Promise<void> {
  const tx = (await db()).transaction(tabelle, 'readwrite')
  await Promise.all([...eintraege.map((e) => tx.store.put(e as never)), tx.done])
}

export async function loeschen(tabelle: Tabelle, kennungen: string[]): Promise<void> {
  const tx = (await db()).transaction(tabelle, 'readwrite')
  await Promise.all([...kennungen.map((k) => tx.store.delete(k)), tx.done])
}

export async function kategorienSichern(liste: Kategorie[]): Promise<void> {
  await wertSetzen('kategorien', liste)
}

export async function kontenSichern(liste: Konto[]): Promise<void> {
  await wertSetzen('konten', liste)
}

export async function wertpapiereSichern(liste: Wertpapier[]): Promise<void> {
  await wertSetzen('wertpapiere', liste)
}

export async function bewertungenSichern(liste: Bewertung[]): Promise<void> {
  await wertSetzen('bewertungen', liste)
}

/** Ganzen Bestand in einem Rutsch ersetzen (nach Abgleich, Import „Ersetzen“, Wiederherstellen) */
export async function bestandErsetzen(b: Bestand): Promise<void> {
  const d = await db()
  const tx = d.transaction(['buchungen', 'auftraege', 'vorlagen', 'werte'], 'readwrite')
  const schritte: Promise<unknown>[] = [
    tx.objectStore('buchungen').clear(),
    tx.objectStore('auftraege').clear(),
    tx.objectStore('vorlagen').clear(),
  ]
  for (const e of b.buchungen) schritte.push(tx.objectStore('buchungen').put(e))
  for (const e of b.auftraege) schritte.push(tx.objectStore('auftraege').put(e))
  for (const e of b.vorlagen) schritte.push(tx.objectStore('vorlagen').put(e))
  schritte.push(tx.objectStore('werte').put(b.kategorien, 'kategorien'))
  schritte.push(tx.objectStore('werte').put(b.konten ?? [], 'konten'))
  schritte.push(tx.objectStore('werte').put(b.wertpapiere ?? [], 'wertpapiere'))
  schritte.push(tx.objectStore('werte').put(b.bewertungen ?? [], 'bewertungen'))
  await Promise.all([...schritte, tx.done])
}

/** Änderungssatz in EINER Transaktion schreiben – schlägt etwas fehl, wird nichts geschrieben */
export async function anwenden(a: Aenderung): Promise<void> {
  const d = await db()
  const tx = d.transaction(['buchungen', 'auftraege', 'vorlagen', 'werte'], 'readwrite')
  const schritte: Promise<unknown>[] = []
  try {
    for (const art of ['buchungen', 'auftraege', 'vorlagen'] as const) {
      const store = tx.objectStore(art)
      for (const k of a.loeschen?.[art] ?? []) schritte.push(store.delete(k))
      for (const e of a.sichern?.[art] ?? []) schritte.push(store.put(e as never))   // ungültige Einträge werfen sofort
    }
    for (const art of ['kategorien', 'konten', 'wertpapiere', 'bewertungen'] as const) {
      if (a[art] !== undefined) schritte.push(tx.objectStore('werte').put(a[art], art))
    }
    await Promise.all([...schritte, tx.done])
  } catch (e) {
    try { tx.abort() } catch { /* schon abgebrochen */ }
    // offene Anfragen der abgebrochenen Transaktion nicht als unbehandelte Fehler liegen lassen
    for (const s of schritte) s.catch(() => undefined)
    tx.done.catch(() => undefined)
    throw e
  }
}

export async function wert<T>(schluessel: string): Promise<T | undefined> {
  return (await (await db()).get('werte', schluessel)) as T | undefined
}

export async function wertSetzen(schluessel: string, w: unknown): Promise<void> {
  await (await db()).put('werte', w, schluessel)
}

export async function wertLoeschen(schluessel: string): Promise<void> {
  await (await db()).delete('werte', schluessel)
}

/** Safari soll die Daten nicht von selbst löschen dürfen */
export async function dauerhaftAnfordern(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}
