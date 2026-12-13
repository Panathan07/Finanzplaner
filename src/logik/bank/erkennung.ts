/**
 * Eigene Konten beim Import wiedererkennen, ohne Kontonummern zu speichern:
 * Gespeichert wird je Konto nur ein gesalzener, absichtlich langsamer Hash (PBKDF2) der IBAN bzw. Kontonummer.
 * Die Nummern selbst leben nur im Speicher, solange die Import-Vorschau offen ist.
 */
import type { Konto, KontoErkennung } from '../../daten/modelle'

const RUNDEN = 20_000
const text = new TextEncoder()

/** IBAN/Kontonummer vereinheitlichen: ohne Leerzeichen, Großbuchstaben; leer = keine Nummer */
export function nummerNormal(roh: string): string {
  return roh.replace(/\s+/g, '').toUpperCase()
}

/** Für die Anzeige: nur die letzten vier Stellen („…2051“) */
export function nummerKurz(nummer: string): string {
  return nummer.length > 4 ? `…${nummer.slice(-4)}` : nummer
}

function base64(bytes: ArrayBuffer | Uint8Array): string {
  let s = ''
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b)
  return btoa(s)
}

export function neuesSalz(): string {
  return base64(crypto.getRandomValues(new Uint8Array(16)))
}

export async function streuwert(nummer: string, salz: string): Promise<string> {
  const schluessel = await crypto.subtle.importKey('raw', text.encode(nummerNormal(nummer)), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: text.encode(salz), iterations: RUNDEN }, schluessel, 256)
  return base64(bits)
}

/**
 * Welche der Nummern gehören zu eigenen Konten? Ergebnis: Nummer → Kontokennung (nur Treffer).
 * Je Salz wird jede Nummer einmal gerechnet (alle Konten teilen sich höchstens wenige Salze).
 */
export async function kontenErkennen(nummern: Iterable<string>, konten: readonly Konto[]): Promise<Map<string, string>> {
  const liste = [...new Set([...nummern].map(nummerNormal).filter((n) => n !== ''))]
  const nachSalz = new Map<string, Map<string, string>>()   // Salz → (Wert → Kennung)
  for (const k of konten) {
    for (const e of k.erkennung) {
      const werte = nachSalz.get(e.salz) ?? new Map<string, string>()
      werte.set(e.wert, k.kennung)
      nachSalz.set(e.salz, werte)
    }
  }
  const treffer = new Map<string, string>()
  await Promise.all([...nachSalz].flatMap(([salz, werte]) => liste.map(async (n) => {
    const k = werte.get(await streuwert(n, salz))
    if (k) treffer.set(n, k)
  })))
  return treffer
}

/** Konto merkt sich die Nummer (als Hash mit dem vorhandenen Salz des Kontos bzw. einem neuen) */
export async function erkennungMerken(konto: Konto, nummer: string): Promise<Konto> {
  const n = nummerNormal(nummer)
  if (n === '') return konto
  const salz = konto.erkennung[0]?.salz ?? neuesSalz()
  const wert = await streuwert(n, salz)
  if (konto.erkennung.some((e) => e.salz === salz && e.wert === wert)) return konto
  const eintrag: KontoErkennung = { salz, wert }
  return { ...konto, erkennung: [...konto.erkennung, eintrag] }
}

