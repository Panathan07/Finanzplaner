/**
 * Automatische Synchronisierung über eine verschlüsselte Datei in einem privaten GitHub-Repository.
 *
 * Ablauf eines Abgleichs (wie in der alten App, nur mit GitHub statt iCloud):
 * 1. Datei lesen (mit SHA) und entschlüsseln
 * 2. Drei-Wege-Abgleich: letzter gemeinsamer Stand (Basis) + lokal + Datei
 * 3. Ergebnis verschlüsselt zurückschreiben – nur mit passender SHA; hat ein anderes Gerät
 *    dazwischen geschrieben (409/422), wird neu gelesen und erneut zusammengeführt
 * 4. Ergebnis lokal übernehmen und als neue Basis merken
 *
 * Wann: beim Start, beim Öffnen (höchstens alle 15 Minuten), beim Verlassen wenn etwas
 * geändert wurde, einige Minuten nach der letzten Änderung, und per Knopf.
 */
import { useSyncExternalStore } from 'react'
import { aenderungen } from '../daten/ereignisse'
import { alsBestand, alsSyncDaten } from '../daten/bestand'
import { planerAusfuehren } from '../daten/aktionen'
import { sichern } from '../daten/sicherung'
import * as speicher from '../daten/speicher'
import * as store from '../daten/store'
import { EINTRAG_ARTEN } from '../daten/arten'
import { datenAuffuellen, fuerDatei, gleich, leererStand, SchemaFehler, zusammenfuehren, type SyncDaten } from './abgleich'
import { dateiLesen, dateiSchreiben, GithubFehler, type Konto } from './github'
import { entschluesseln, KryptoFehler, verschluesseln } from './krypto'
import { DEMO } from '../daten/demo'

export interface SyncKonto extends Konto {
  passphrase: string
}

const S = {
  konto: 'sync.konto',
  basis: 'sync.basis',
  letzter: 'sync.letzter',
  offen: 'sync.offen',
} as const

export const MINDEST_ABSTAND = 15 * 60_000
export const NACH_AENDERUNG = 3 * 60_000
const VERSUCHE = 4

// MARK: Zustand für die Oberfläche

export interface SyncStatus {
  aktiv: boolean
  beschaeftigt: boolean
  /** Kurztext fürs Daten-Tab, `null` wenn aus */
  ziel: string | null
  repo: string | null
  letzter: number | null
  offen: boolean
  fehler: string | null
  meldung: string | null
}

let status: SyncStatus = {
  aktiv: false, beschaeftigt: false, ziel: null, repo: null, letzter: null, offen: false, fehler: null, meldung: null,
}
const zuhoerer = new Set<() => void>()

function setzen(teil: Partial<SyncStatus>) {
  status = { ...status, ...teil }
  status.ziel = status.aktiv ? 'GitHub' : null
  for (const z of zuhoerer) z()
}

/** Aktueller Stand (ohne React) */
export function syncStatus(): SyncStatus {
  return status
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (z) => {
      zuhoerer.add(z)
      return () => zuhoerer.delete(z)
    },
    () => status,
  )
}


// MARK: Einrichtung

export async function kontoLesen(): Promise<SyncKonto | null> {
  return (await speicher.wert<SyncKonto>(S.konto)) ?? null
}

/** Zustand aus dem Speicher holen (beim Start) */
export async function statusLaden(): Promise<void> {
  const konto = await kontoLesen()
  setzen({
    aktiv: konto !== null,
    repo: konto?.repo ?? null,
    letzter: (await speicher.wert<number>(S.letzter)) ?? null,
    offen: (await speicher.wert<boolean>(S.offen)) ?? false,
  })
}

/**
 * Synchronisierung einschalten und sofort abgleichen.
 * Liegt schon eine Datei im Repository, wird sie mit den lokalen Daten zusammengeführt (nichts geht verloren).
 */
export async function einschalten(konto: SyncKonto): Promise<void> {
  if (DEMO) throw new Error('Im Demo-Modus ist die Synchronisierung gesperrt.')
  // Erst prüfen, ob die Passphrase zur vorhandenen Datei passt – bevor etwas gespeichert wird
  const datei = await dateiLesen(konto)
  if (datei) datenAuffuellen((await entschluesseln<unknown>(datei.text, konto.passphrase)).wert)   // auch: neuere Version?
  await speicher.wertSetzen(S.konto, konto)
  await speicher.wertLoeschen(S.basis)
  await speicher.wertSetzen(S.offen, true)
  setzen({ aktiv: true, repo: konto.repo, offen: true, fehler: null, meldung: null })
  await abgleichen()
}

/** Neuen Token eintragen (z. B. wenn der alte abgelaufen ist) und gleich abgleichen */
export async function tokenErsetzen(token: string): Promise<void> {
  const konto = await kontoLesen()
  if (!konto) return
  await speicher.wertSetzen(S.konto, { ...konto, token: token.trim() })
  await abgleichen()
}

/** Ausschalten: Zugangsdaten und Basis vergessen; die lokalen Daten bleiben, ebenso die Datei auf GitHub */
export async function ausschalten(): Promise<void> {
  await speicher.wertLoeschen(S.konto)
  await speicher.wertLoeschen(S.basis)
  await speicher.wertLoeschen(S.letzter)
  setzen({ aktiv: false, repo: null, letzter: null, fehler: null, meldung: null })
}

// MARK: Abgleich

let laufend: Promise<void> | null = null
let nochmal = false

/** Abgleich starten; läuft schon einer, wird danach genau ein weiterer ausgeführt */
export function abgleichen(): Promise<void> {
  if (DEMO) return Promise.resolve()
  if (laufend) {
    nochmal = true
    return laufend
  }
  laufend = (async () => {
    try {
      do {
        nochmal = false
        await einmalAbgleichen()
      } while (nochmal)
    } finally {
      laufend = null
    }
  })()
  return laufend
}

function ohneGrabsteine(d: SyncDaten): SyncDaten {
  return { ...d, geloescht: {} }
}

async function einmalAbgleichen(): Promise<void> {
  const konto = await kontoLesen()
  if (!konto) return
  setzen({ beschaeftigt: true, fehler: null })
  try {
    let ergebnis: { lokalGeaendert: boolean; neu: number } | null = null
    for (let versuch = 1; versuch <= VERSUCHE && !ergebnis; versuch++) {
      ergebnis = await versuchen(konto)
    }
    if (!ergebnis) throw new Error('Andere Geräte schreiben gerade ständig – später noch einmal versuchen.')

    const jetzt = Date.now()
    await speicher.wertSetzen(S.letzter, jetzt)
    // Neu übernommene Daueraufträge sofort ausführen (feste Kennungen → keine Doppel)
    const geplant = await planerAusfuehren()
    const offen = geplant > 0
    await speicher.wertSetzen(S.offen, offen)
    // Übernommene Änderungen sofort anzeigen (planerAusfuehren lädt selbst neu)
    if (ergebnis.lokalGeaendert && geplant === 0) await store.neuLaden('Abgleich')
    setzen({
      letzter: jetzt,
      offen,
      meldung: ergebnis.neu > 0 ? `${ergebnis.neu} Änderung${ergebnis.neu === 1 ? '' : 'en'} von anderen Geräten übernommen` : 'Alles auf dem neuesten Stand',
    })
    if (offen) nochmal = true
  } catch (e) {
    setzen({ fehler: fehlerText(e) })
    // Lokale Änderungen konnten nicht hochgeladen werden → zusätzlich auf diesem Gerät sichern
    if (status.offen) await sichern('notfall').catch(() => undefined)
  } finally {
    setzen({ beschaeftigt: false })
  }
}

function fehlerText(e: unknown): string {
  if (e instanceof GithubFehler || e instanceof KryptoFehler || e instanceof SchemaFehler) return e.message
  if (e instanceof Error) return e.message
  return 'Unbekannter Fehler beim Abgleich.'
}

/** Ein Durchlauf; `null` bei Schreibkonflikt (dann neuer Versuch) */
async function versuchen(konto: SyncKonto): Promise<{ lokalGeaendert: boolean; neu: number } | null> {
  const gespeicherteBasis = await speicher.wert<unknown>(S.basis)
  const basis = gespeicherteBasis ? datenAuffuellen(gespeicherteBasis) : null
  const lokalBestand = await speicher.bestandLaden()
  const lokal = alsSyncDaten(lokalBestand)

  const datei = await dateiLesen(konto)
  let entfernt = leererStand()
  let salz: string | undefined
  if (datei) {
    const e = await entschluesseln<unknown>(datei.text, konto.passphrase)
    entfernt = datenAuffuellen(e.wert)   // neuere App-Version → SchemaFehler, nichts wird überschrieben
    salz = e.salz
  }

  const zusammen = zusammenfuehren(basis, lokal, entfernt)

  if (!datei || !gleich(zusammen, entfernt)) {
    try {
      await dateiSchreiben(konto, await verschluesseln(fuerDatei(zusammen), konto.passphrase, salz), datei?.sha ?? null)
    } catch (e) {
      if (e instanceof GithubFehler && e.art === 'konflikt') return null
      throw e
    }
  }

  const lokalGeaendert = !gleich(ohneGrabsteine(zusammen), ohneGrabsteine(lokal))
  if (lokalGeaendert) {
    // Hat der Nutzer während des Abgleichs etwas geändert? Dann nicht überschreiben, sondern neu abgleichen
    const aktuell = alsSyncDaten(await speicher.bestandLaden())
    if (!gleich(aktuell, lokal)) {
      await speicher.wertSetzen(S.basis, zusammen)
      return null
    }
    await sichern('abgleich', { bestand: lokalBestand })
    await speicher.bestandErsetzen(alsBestand(zusammen))
  }
  await speicher.wertSetzen(S.basis, zusammen)
  return { lokalGeaendert, neu: lokalGeaendert ? unterschiede(lokal, zusammen) : 0 }
}

function unterschiede(alt: SyncDaten, neu: SyncDaten): number {
  let n = 0
  for (const art of EINTRAG_ARTEN) {
    const a = alt[art] as Record<string, unknown>
    const b = neu[art] as Record<string, unknown>
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!gleich(a[k], b[k])) n++
  }
  if (!gleich(alt.kategorien, neu.kategorien)) n++
  return n
}

// MARK: Auslöser

let zeitgeber: ReturnType<typeof setTimeout> | undefined
let gestartet = false

/** Einmal beim App-Start aufrufen */
export async function starten(): Promise<void> {
  if (gestartet || DEMO) return   // im Demo-Modus nie abgleichen
  gestartet = true
  await statusLaden()

  aenderungen.addEventListener('geaendert', () => {
    if (!status.aktiv) return
    void speicher.wertSetzen(S.offen, true)
    setzen({ offen: true })
    clearTimeout(zeitgeber)
    zeitgeber = setTimeout(() => void abgleichen(), NACH_AENDERUNG)
  })

  document.addEventListener('visibilitychange', () => {
    if (!status.aktiv) return
    if (document.visibilityState === 'hidden') {
      if (status.offen) {
        clearTimeout(zeitgeber)
        void abgleichen()
      }
    } else if (status.offen || !status.letzter || Date.now() - status.letzter > MINDEST_ABSTAND) {
      void abgleichen()
    }
  })

  window.addEventListener('online', () => {
    if (status.aktiv && (status.offen || status.fehler)) void abgleichen()
  })

  if (status.aktiv) void abgleichen()
}
