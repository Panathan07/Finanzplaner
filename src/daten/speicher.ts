/**
 * Dauerhafter Speicher auf dem Gerät (IndexedDB).
 *
 * Version 2 (Dez. 2026): ein Store je Datenart aus dem Register (`arten.ts`, Schlüssel = kennung).
 * `werte` hält alles Übrige: Kategorien (Liste mit Reihenfolge), Basis-Stand des Abgleichs,
 * lokale Sicherungen, Einstellungen …
 *
 * Migrationen laufen beim Öffnen in der Upgrade-Transaktion – also ganz oder gar nicht.
 *   1 → 2: Konten, Wertpapiere und Bewertungen ziehen aus `werte` in eigene Stores.
 *          Vorher wird der ganze Stand als Sicherung abgelegt („Vor Speicher-Umstellung“).
 */
import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction, type StoreNames } from 'idb'
import { EINTRAG_ARTEN, ERSETZBARE_ARTEN, leererBestand, type Eintrag, type EintragArt } from './arten'
import type { Aenderung, Bestand, Kategorie } from './modelle'
import { DEMO } from './demo'

interface Schema extends DBSchema {
  buchungen: { key: string; value: Eintrag<'buchungen'>; indexes: { datum: number } }
  auftraege: { key: string; value: Eintrag<'auftraege'> }
  vorlagen: { key: string; value: Eintrag<'vorlagen'> }
  konten: { key: string; value: Eintrag<'konten'> }
  wertpapiere: { key: string; value: Eintrag<'wertpapiere'> }
  bewertungen: { key: string; value: Eintrag<'bewertungen'> }
  werte: { key: string; value: unknown }
}

// Jede Einzel-Art aus dem Register hat einen Store (sonst Typfehler hier)
const STORES_VOLLSTAENDIG: Exclude<EintragArt, StoreNames<Schema>> extends never ? true : never = true
void STORES_VOLLSTAENDIG

export type { Bestand } from './modelle'

/** Eigene Datenbank für den Demo-Modus – die echten Daten bleiben unberührt */
export const NAME = DEMO ? 'finanzplaner-demo' : 'finanzplaner'
export const VERSION = 2
/** Hier legt die Migration die Kopie des alten Stands ab; `sicherung.ts` übernimmt sie in die Liste */
export const UMSTELLUNG_SICHERUNG = 'umstellung.sicherung'

let verbindung: Promise<IDBPDatabase<Schema>> | null = null
const ALLE_STORES: StoreNames<Schema>[] = [...EINTRAG_ARTEN, 'werte']

type Upgrade = IDBPTransaction<Schema, StoreNames<Schema>[], 'versionchange'>

/** Version 1 → 2: Listen aus `werte` in eigene Stores verschieben (in der Upgrade-Transaktion) */
async function nachVersion2(tx: Upgrade): Promise<void> {
  const werte = tx.objectStore('werte')
  const [buchungen, auftraege, vorlagen, kategorien, ...listen] = await Promise.all([
    tx.objectStore('buchungen').getAll(),
    tx.objectStore('auftraege').getAll(),
    tx.objectStore('vorlagen').getAll(),
    werte.get('kategorien'),
    werte.get('konten'),
    werte.get('wertpapiere'),
    werte.get('bewertungen'),
  ])
  const [konten, wertpapiere, bewertungen] = listen.map((l) => (Array.isArray(l) ? l : []))
  const vorher: Bestand = {
    buchungen, auftraege, vorlagen, kategorien: Array.isArray(kategorien) ? kategorien : [],
    konten, wertpapiere, bewertungen,
  }
  const schritte: Promise<unknown>[] = []
  // Sicherheitskopie nur, wenn es überhaupt Daten gibt
  if (Object.values(vorher).some((l) => l.length > 0)) {
    schritte.push(werte.put({ datum: Date.now(), bestand: vorher }, UMSTELLUNG_SICHERUNG))
  }
  for (const e of konten) schritte.push(tx.objectStore('konten').put(e))
  for (const e of wertpapiere) schritte.push(tx.objectStore('wertpapiere').put(e))
  for (const e of bewertungen) schritte.push(tx.objectStore('bewertungen').put(e))
  for (const s of ['konten', 'wertpapiere', 'bewertungen']) schritte.push(werte.delete(s))
  await Promise.all(schritte)
}

function oeffnen(): Promise<IDBPDatabase<Schema>> {
  return new Promise((ok, fehler) => {
    openDB<Schema>(NAME, VERSION, {
      upgrade(d, alt, _neu, tx) {
        if (alt < 1) {
          const buchungen = d.createObjectStore('buchungen', { keyPath: 'kennung' })
          buchungen.createIndex('datum', 'datum')
          d.createObjectStore('auftraege', { keyPath: 'kennung' })
          d.createObjectStore('vorlagen', { keyPath: 'kennung' })
          d.createObjectStore('werte')
        }
        if (alt < 2) {
          d.createObjectStore('konten', { keyPath: 'kennung' })
          d.createObjectStore('wertpapiere', { keyPath: 'kennung' })
          d.createObjectStore('bewertungen', { keyPath: 'kennung' })
          // Schlägt das Verschieben fehl, wird die ganze Umstellung abgebrochen – die Daten bleiben in Version 1
          if (alt >= 1) nachVersion2(tx).catch(() => { try { tx.abort() } catch { /* schon beendet */ } })
        }
      },
      // Eine ältere App-Version ist noch in einem anderen Fenster offen und hält die Datenbank fest
      blocked() {
        fehler(new Error('Der Finanzplaner ist noch in einem anderen Fenster oder Tab geöffnet. Bitte dort schließen und diese Seite neu laden.'))
      },
      // Eine neuere App-Version will umstellen: Verbindung freigeben und neu laden, damit sie weitermachen kann
      blocking(_aktuell, _neu, ereignis) {
        ;(ereignis.target as IDBDatabase).close()
        verbindung = null
        if (typeof location !== 'undefined' && typeof window !== 'undefined') location.reload()
      },
    }).then(ok, fehler)
  })
}

function db(): Promise<IDBPDatabase<Schema>> {
  verbindung ??= oeffnen()
  verbindung.catch(() => { verbindung = null })   // nächster Zugriff versucht es erneut
  return verbindung
}

/** Nur für Tests: Verbindung schließen und vergessen */
export async function schliessen(): Promise<void> {
  if (verbindung) (await verbindung.catch(() => null))?.close()
  verbindung = null
}

export async function bestandLaden(): Promise<Bestand> {
  const d = await db()
  const tx = d.transaction(ALLE_STORES, 'readonly')
  const b = leererBestand() as unknown as Record<string, unknown[]>
  const [kategorien, ...listen] = await Promise.all([
    tx.objectStore('werte').get('kategorien') as Promise<Kategorie[] | undefined>,
    ...EINTRAG_ARTEN.map((art) => tx.objectStore(art).getAll() as Promise<unknown[]>),
  ])
  EINTRAG_ARTEN.forEach((art, i) => { b[art] = listen[i] })
  b.kategorien = kategorien ?? []
  return b as unknown as Bestand
}

/** Einträge anlegen oder ersetzen */
export async function sichern<A extends EintragArt>(art: A, eintraege: Eintrag<A>[]): Promise<void> {
  await anwenden({ sichern: { [art]: eintraege } })
}

export async function loeschen(art: EintragArt, kennungen: string[]): Promise<void> {
  await anwenden({ loeschen: { [art]: kennungen } })
}

export async function kategorienSichern(liste: Kategorie[]): Promise<void> {
  await anwenden({ kategorien: liste })
}

/** Ganzen Bestand in einem Rutsch ersetzen (nach Abgleich, Import „Ersetzen“, Wiederherstellen) */
export async function bestandErsetzen(b: Bestand): Promise<void> {
  await schreiben({ kategorien: b.kategorien }, b)
}

/**
 * Änderungssatz in EINER Transaktion schreiben – schlägt etwas fehl, wird nichts geschrieben.
 * Reihenfolge wie `aenderungAnwenden`: ganze Listen ersetzen, dann löschen, dann sichern.
 */
export async function anwenden(a: Aenderung): Promise<void> {
  await schreiben(a)
}

/** `alles`: zusätzlich jede Einzel-Art komplett durch diesen Bestand ersetzen */
async function schreiben(a: Aenderung, alles?: Bestand): Promise<void> {
  const d = await db()
  const tx = d.transaction(ALLE_STORES, 'readwrite')
  const schritte: Promise<unknown>[] = []
  try {
    const ersetzen = (art: EintragArt, liste: readonly unknown[]) => {
      const store = tx.objectStore(art)
      schritte.push(store.clear())
      for (const e of liste) schritte.push(store.put(e as never))
    }
    if (alles) for (const art of EINTRAG_ARTEN) ersetzen(art, alles[art])
    for (const art of ERSETZBARE_ARTEN) {
      const liste = a[art]
      if (liste === undefined) continue
      if (art === 'kategorien') schritte.push(tx.objectStore('werte').put(liste, 'kategorien'))
      else ersetzen(art, liste)
    }
    for (const art of EINTRAG_ARTEN) {
      const store = tx.objectStore(art)
      for (const k of a.loeschen?.[art] ?? []) schritte.push(store.delete(k))
      for (const e of a.sichern?.[art] ?? []) schritte.push(store.put(e as never))   // ungültige Einträge werfen sofort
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
