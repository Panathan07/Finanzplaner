/**
 * Lokale Sicherung: regelmäßige Kopien aller Daten auf diesem Gerät (IndexedDB).
 *
 * - Automatisch einmal am Tag (beim Öffnen, beim Zurückkehren, stündlich und kurz nach Änderungen),
 *   aber nur, wenn sich seit der letzten Sicherung etwas geändert hat.
 * - Zusätzlich vor allem, was viel überschreibt: Abgleich, Import, Wiederherstellen.
 * - Ältere Sicherungen werden ausgedünnt: die letzten 10 immer, dann eine pro Tag (2 Wochen),
 *   eine pro Woche (2 Monate) und eine pro Monat (1 Jahr).
 * - Wiederherstellen: zusammenführen (nichts löschen) oder den Stand von damals übernehmen.
 * - Als Datei sichern / aus Datei wiederherstellen (JSON).
 */
import { gleich, zusammenfuehren } from '../sync/abgleich'
import { ALLE_ARTEN, bestandAuffuellen, kennungVon, SPAETER_DAZU } from './arten'
import { alsBestand, alsSyncDaten } from './bestand'
import { aenderungen } from './ereignisse'
import { bestandErsetzen, bestandLaden, UMSTELLUNG_SICHERUNG, wert, wertLoeschen, wertSetzen, type Bestand } from './speicher'
import type { Zeitpunkt } from './modelle'

export type SicherungsGrund = 'automatisch' | 'manuell' | 'abgleich' | 'import' | 'wiederherstellen' | 'notfall' | 'umstellung'

/** Kurzinfo einer Sicherung (die Daten selbst liegen getrennt) */
export interface SicherungInfo {
  id: string
  datum: Zeitpunkt
  grund: SicherungsGrund
  buchungen: number
  auftraege: number
  kategorien: number
  pruefsumme: string
}

export const GRUND_TEXT: Record<SicherungsGrund, string> = {
  automatisch: 'Automatisch',
  manuell: 'Von Hand',
  abgleich: 'Vor Abgleich',
  import: 'Vor Import',
  wiederherstellen: 'Vor Wiederherstellen',
  notfall: 'Abgleich fehlgeschlagen',
  umstellung: 'Vor Speicher-Umstellung',
}

const INDEX = 'sicherung.index'
const DATEN = (id: string) => `sicherung.daten.${id}`
/**
 * Einzelne Sicherungen, die außerhalb dieses Moduls abgelegt werden (`{ datum, bestand }`) –
 * beim ersten Lesen übernommen: frühere Notfall-Sicherung und die Kopie vor der Speicher-Umstellung.
 */
const UEBERNEHMEN: { schluessel: string; grund: SicherungsGrund }[] = [
  { schluessel: 'notfall.sicherung', grund: 'notfall' },
  { schluessel: UMSTELLUNG_SICHERUNG, grund: 'umstellung' },
]

const TAG = 86_400_000

/** Meldet `geaendert`, wenn Sicherungen dazukommen oder wegfallen */
export const sicherungAenderungen = new EventTarget()

// Alle Zugriffe nacheinander – automatische und ausgelöste Sicherungen dürfen sich nicht überholen
let kette: Promise<unknown> = Promise.resolve()
function nacheinander<T>(f: () => Promise<T>): Promise<T> {
  const p = kette.then(f, f)
  kette = p.catch(() => undefined)
  return p
}

// MARK: Prüfsumme

function sortiert<T>(liste: T[], schluessel: (e: T) => string): T[] {
  return [...liste].sort((a, b) => (schluessel(a) < schluessel(b) ? -1 : schluessel(a) > schluessel(b) ? 1 : 0))
}

/** Gleicher Inhalt → gleiche Prüfsumme (unabhängig von der Reihenfolge) */
export function pruefsumme(b: Bestand): string {
  const teile: unknown[] = []
  for (const art of ALLE_ARTEN) {
    const liste = (b[art] ?? []) as unknown[]
    // Später dazugekommene Arten nur, wenn es Einträge gibt – so bleiben Prüfsummen älterer Sicherungen vergleichbar
    if (SPAETER_DAZU.has(art) && liste.length === 0) continue
    // Kategorien mit Reihenfolge, alle anderen sortiert (Reihenfolge egal)
    teile.push(art === 'kategorien' ? liste : sortiert(liste, (e) => kennungVon(art, e)))
  }
  const text = JSON.stringify(teile)
  // FNV-1a, zweimal mit verschiedenem Start → 64 Bit
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ text.length
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193)
    h2 = Math.imul(h2 ^ c, 0x01000193) ^ (h1 >>> 7)
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')
}

// MARK: Ausdünnen

function tagSchluessel(t: number): string {
  const d = new Date(t)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}
function wochenSchluessel(t: number): string {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))   // Montag
  return tagSchluessel(d.getTime())
}
function monatsSchluessel(t: number): string {
  const d = new Date(t)
  return `${d.getFullYear()}-${d.getMonth()}`
}

/** Welche Sicherungen bleiben? (Liste beliebig sortiert; Ergebnis: neueste zuerst) */
export function ausduennen(liste: SicherungInfo[], jetzt: Zeitpunkt): SicherungInfo[] {
  const neueste = [...liste].sort((a, b) => b.datum - a.datum)
  const gesehen = new Set<string>()
  const bleiben: SicherungInfo[] = []
  neueste.forEach((s, i) => {
    const alter = jetzt - s.datum
    const fach = alter <= 14 * TAG ? `t${tagSchluessel(s.datum)}`
      : alter <= 60 * TAG ? `w${wochenSchluessel(s.datum)}`
      : alter <= 366 * TAG ? `m${monatsSchluessel(s.datum)}`
      : null
    const neu = fach !== null && !gesehen.has(fach)
    if (fach) gesehen.add(fach)
    if (i < 10 || neu) bleiben.push(s)
  })
  return bleiben
}

// MARK: Lesen

async function indexLesen(): Promise<SicherungInfo[]> {
  let liste = (await wert<SicherungInfo[]>(INDEX)) ?? []
  for (const { schluessel, grund } of UEBERNEHMEN) {
    const alt = await wert<{ datum: Zeitpunkt; bestand: Partial<Bestand> }>(schluessel)
    if (!alt?.bestand) continue
    const bestand = bestandAuffuellen(alt.bestand)
    const info = infoFuer(bestand, grund, alt.datum)
    await wertSetzen(DATEN(info.id), bestand)
    liste = [...liste, info]
    await wertSetzen(INDEX, liste)
    await wertLoeschen(schluessel)
  }
  return liste.sort((a, b) => b.datum - a.datum)
}

/** Alle Sicherungen, neueste zuerst */
export function sicherungenLesen(): Promise<SicherungInfo[]> {
  return nacheinander(indexLesen)
}

/** Die Daten einer Sicherung (null, wenn es sie nicht mehr gibt) */
export async function sicherungLaden(id: string): Promise<Bestand | null> {
  const b = await wert<Partial<Bestand>>(DATEN(id))
  return b && Array.isArray(b.buchungen) ? bestandAuffuellen(b) : null
}

// MARK: Anlegen

function infoFuer(b: Bestand, grund: SicherungsGrund, datum: Zeitpunkt): SicherungInfo {
  return {
    id: `${datum.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    datum,
    grund,
    buchungen: b.buchungen.length,
    auftraege: b.auftraege.length,
    kategorien: b.kategorien.length,
    pruefsumme: pruefsumme(b),
  }
}

async function anlegen(b: Bestand, grund: SicherungsGrund, jetzt: Zeitpunkt, erzwingen: boolean): Promise<SicherungInfo | null> {
  const liste = await indexLesen()
  const info = infoFuer(b, grund, jetzt)
  // Nichts geändert seit der letzten Sicherung → keine neue (außer von Hand)
  if (!erzwingen && liste[0]?.pruefsumme === info.pruefsumme) return null
  await wertSetzen(DATEN(info.id), b)
  const bleiben = ausduennen([info, ...liste], jetzt)
  const ids = new Set(bleiben.map((s) => s.id))
  await wertSetzen(INDEX, bleiben)
  for (const s of liste) if (!ids.has(s.id)) await wertLoeschen(DATEN(s.id))
  sicherungAenderungen.dispatchEvent(new Event('geaendert'))
  return info
}

/**
 * Legt eine Sicherung an (`bestand` weglassen = aktuelle Daten). Gibt `null` zurück, wenn sich seit
 * der letzten Sicherung nichts geändert hat – mit `erzwingen` wird trotzdem gesichert.
 */
export function sichern(
  grund: SicherungsGrund,
  { bestand, jetzt = Date.now(), erzwingen = false }: { bestand?: Bestand; jetzt?: Zeitpunkt; erzwingen?: boolean } = {},
): Promise<SicherungInfo | null> {
  return nacheinander(async () => anlegen(bestand ?? (await bestandLaden()), grund, jetzt, erzwingen))
}

/** Tägliche Sicherung, falls heute noch keine angelegt wurde und sich etwas geändert hat */
export function automatischSichern(jetzt: Zeitpunkt = Date.now()): Promise<SicherungInfo | null> {
  return nacheinander(async () => {
    const liste = await indexLesen()
    const heute = tagSchluessel(jetzt)
    if (liste.some((s) => s.grund === 'automatisch' && tagSchluessel(s.datum) === heute)) return null
    return anlegen(await bestandLaden(), 'automatisch', jetzt, false)
  })
}

// MARK: Wiederherstellen

/** Wie viele Einträge sind neu, anders oder weggefallen? */
function aenderungenZaehlen(vorher: Bestand, nachher: Bestand): number {
  let anzahl = 0
  for (const art of ALLE_ARTEN) {
    const kennung = (e: unknown) => kennungVon(art, e)
    const alt = vorher[art] as unknown[], neu = nachher[art] as unknown[]
    const altNach = new Map(alt.map((e) => [kennung(e), e]))
    const neuNach = new Set(neu.map(kennung))
    for (const e of neu) {
      const a = altNach.get(kennung(e))
      if (a === undefined || !gleich(a, e)) anzahl++
    }
    for (const k of altNach.keys()) if (!neuNach.has(k)) anzahl++
  }
  return anzahl
}

export type WiederherstellenArt = 'zusammenfuehren' | 'ersetzen'

export interface WiederherstellenErgebnis {
  anzahl: number
  meldung: string
}

/**
 * Stellt eine Sicherung wieder her – vorher wird der aktuelle Stand gesichert.
 * - `zusammenfuehren`: holt Fehlendes zurück, löscht nichts, verdoppelt nichts.
 * - `ersetzen`: alles wie damals (später Hinzugekommenes fällt weg).
 *
 * `ersetzen` schreibt das Ergebnis – in der Oberfläche `bestandErsetzen` aus `useDaten()`.
 */
export async function wiederherstellen(
  quelle: Bestand,
  art: WiederherstellenArt,
  schreiben: (b: Bestand) => Promise<boolean | void> = bestandErsetzen,
): Promise<WiederherstellenErgebnis> {
  const aktuell = await bestandLaden()
  const ziel = art === 'ersetzen'
    ? quelle
    : alsBestand(zusammenfuehren(null, alsSyncDaten(aktuell), alsSyncDaten(quelle), false))
  const anzahl = aenderungenZaehlen(aktuell, ziel)
  if (anzahl > 0) {
    await sichern('wiederherstellen', { bestand: aktuell })
    if ((await schreiben(ziel)) === false) throw new Error('Die Daten konnten nicht gespeichert werden.')
  }
  const e = anzahl === 1 ? 'Eintrag' : 'Einträge'
  return {
    anzahl,
    meldung: anzahl === 0
      ? (art === 'ersetzen' ? 'Die Daten entsprechen bereits dieser Sicherung.' : 'Die Sicherung enthält nichts, was fehlt.')
      : art === 'ersetzen'
        ? `Stand der Sicherung übernommen (${anzahl} ${e} geändert). Der vorherige Stand ist als Sicherung „Vor Wiederherstellen“ abgelegt.`
        : `${anzahl} ${e} aus der Sicherung zurückgeholt.`,
  }
}

// MARK: Datei

const FORMAT = 'finanzplaner-sicherung'
/** Version der Sicherungsdatei – bei Änderungen, die ältere Apps nicht lesen könnten, erhöhen */
const DATEI_VERSION = 1

export function dateiInhalt(b: Bestand, datum: Zeitpunkt = Date.now()): string {
  return JSON.stringify({ format: FORMAT, version: DATEI_VERSION, datum, bestand: b })
}

export function dateiNameFuer(datum: Zeitpunkt = Date.now()): string {
  const d = new Date(datum)
  const zwei = (n: number) => String(n).padStart(2, '0')
  return `Finanzplaner-Sicherung ${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}.json`
}

/** Liest eine Sicherungsdatei (auch die alte Notfall-Sicherung der früheren App-Version: `{datum, bestand}`) */
export function dateiLesen(text: string): { datum: Zeitpunkt | null; bestand: Bestand } {
  let d: unknown
  try { d = JSON.parse(text) } catch { throw new Error('Die Datei ist keine Sicherung (kein gültiges JSON).') }
  const o = d as { datum?: unknown; version?: unknown; bestand?: Partial<Bestand> }
  const b = o?.bestand
  if (!b || !Array.isArray(b.buchungen)) throw new Error('Die Datei ist keine Finanzplaner-Sicherung.')
  if (typeof o.version === 'number' && o.version > DATEI_VERSION) {
    throw new Error('Die Sicherung stammt von einer neueren Version der App. Bitte die Seite neu laden.')
  }
  return { datum: typeof o.datum === 'number' ? o.datum : null, bestand: bestandAuffuellen(b) }
}

// MARK: Zeitplan

let gestartet = false

/** Richtet die automatische Sicherung ein (einmal beim App-Start) */
export function sicherungStarten(): void {
  if (gestartet) return
  gestartet = true
  const pruefen = () => void automatischSichern().catch(() => undefined)
  pruefen()
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pruefen() })
  setInterval(pruefen, 60 * 60_000)
  let timer: ReturnType<typeof setTimeout> | undefined
  aenderungen.addEventListener('geaendert', () => {
    clearTimeout(timer)
    timer = setTimeout(pruefen, 60_000)
  })
}
