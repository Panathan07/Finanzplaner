/**
 * Datumsrechnung in Ortszeit – verhält sich wie Swifts `Calendar.current`:
 * Monat/Jahr addieren schneidet am Monatsende ab (31. Jan + 1 Monat = 28./29. Feb).
 */
import type { Zeitpunkt } from '../daten/modelle'

/** Apple zählt Sekunden ab dem 1.1.2001 (UTC) – so stehen Daten in der alten Speicherdatei */
const APPLE_EPOCHE_MS = Date.UTC(2001, 0, 1)

export function ausAppleDatum(sekunden: number): Zeitpunkt {
  return APPLE_EPOCHE_MS + sekunden * 1000
}

export function zuAppleDatum(t: Zeitpunkt): number {
  return (t - APPLE_EPOCHE_MS) / 1000
}

export function tagesAnfang(t: Zeitpunkt): Zeitpunkt {
  const d = new Date(t)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

/** Letzte Sekunde des Tages (23:59:59) */
export function tagesEnde(t: Zeitpunkt): Zeitpunkt {
  const d = new Date(t)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - 1000
}

export function monatsAnfang(t: Zeitpunkt): Zeitpunkt {
  const d = new Date(t)
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime()
}

/** Letzte Sekunde des Monats */
export function monatsEnde(t: Zeitpunkt): Zeitpunkt {
  const d = new Date(t)
  return new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime() - 1000
}

export function gleicherMonat(a: Zeitpunkt, b: Zeitpunkt): boolean {
  const x = new Date(a), y = new Date(b)
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth()
}

export function gleicherTag(a: Zeitpunkt, b: Zeitpunkt): boolean {
  return tagesAnfang(a) === tagesAnfang(b)
}

/** Tage addieren (Uhrzeit bleibt, auch über Sommer-/Winterzeit hinweg) */
export function plusTage(t: Zeitpunkt, n: number): Zeitpunkt {
  const d = new Date(t)
  d.setDate(d.getDate() + n)
  return d.getTime()
}

/** Monate addieren; Tag wird auf das Monatsende begrenzt (wie Calendar.date(byAdding: .month)) */
export function plusMonate(t: Zeitpunkt, n: number): Zeitpunkt {
  const d = new Date(t)
  const tag = d.getDate()
  const ziel = new Date(d.getFullYear(), d.getMonth() + n, 1, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds())
  const letzter = new Date(ziel.getFullYear(), ziel.getMonth() + 1, 0).getDate()
  ziel.setDate(Math.min(tag, letzter))
  return ziel.getTime()
}

export function plusJahre(t: Zeitpunkt, n: number): Zeitpunkt {
  return plusMonate(t, n * 12)
}

/** „2026-12-11“ (Ortszeit) – z. B. für Dateinamen und Datumsfelder */
export function isoTag(t: Zeitpunkt): string {
  const d = new Date(t)
  const zwei = (x: number) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`
}

/** „2026-12-11“ → Tagesanfang in Ortszeit */
export function ausIsoTag(text: string): Zeitpunkt | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (!m) return null
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime()
}
