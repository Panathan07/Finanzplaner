/**
 * Ende-zu-Ende-Verschlüsselung der Sync-Datei.
 *
 * - Schlüssel: PBKDF2-SHA256 (600 000 Runden) aus der Passphrase + zufälligem Salz
 * - Verfahren: AES-256-GCM mit frischem IV bei jedem Schreiben
 * - Inhalt: JSON, vorher mit gzip gepackt
 *
 * GitHub sieht nur die verschlüsselte Hülle – ohne Passphrase sind die Daten nicht lesbar.
 */

export const RUNDEN = 600_000

export interface Huelle {
  format: 'finanzplaner-verschluesselt'
  version: 1
  kdf: 'PBKDF2-SHA256'
  runden: number
  salz: string
  iv: string
  daten: string
}

export class KryptoFehler extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'KryptoFehler'
  }
}

// MARK: Base64 (auch für große Daten)

export function zuBase64(bytes: Uint8Array): string {
  let text = ''
  const schritt = 0x8000
  for (let i = 0; i < bytes.length; i += schritt) {
    text += String.fromCharCode(...bytes.subarray(i, i + schritt))
  }
  return btoa(text)
}

export function ausBase64(text: string): Uint8Array<ArrayBuffer> {
  const roh = atob(text.replace(/\s/g, ''))
  const bytes = new Uint8Array(roh.length)
  for (let i = 0; i < roh.length; i++) bytes[i] = roh.charCodeAt(i)
  return bytes
}

// MARK: gzip

async function durchStrom(bytes: Uint8Array<ArrayBuffer>, strom: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> {
  const antwort = new Response(new Blob([bytes]).stream().pipeThrough(strom))
  return new Uint8Array(await antwort.arrayBuffer())
}

const packen = (b: Uint8Array<ArrayBuffer>) => durchStrom(b, new CompressionStream('gzip'))
const entpacken = (b: Uint8Array<ArrayBuffer>) => durchStrom(b, new DecompressionStream('gzip'))

// MARK: Schlüssel

const schluesselCache = new Map<string, Promise<CryptoKey>>()

export function schluesselAbleiten(passphrase: string, salz: Uint8Array<ArrayBuffer>, runden = RUNDEN): Promise<CryptoKey> {
  const id = `${runden}|${zuBase64(salz)}|${passphrase}`
  let k = schluesselCache.get(id)
  if (!k) {
    k = (async () => {
      const basis = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey'])
      return crypto.subtle.deriveKey(
        { name: 'PBKDF2', hash: 'SHA-256', salt: salz, iterations: runden },
        basis,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt'],
      )
    })()
    schluesselCache.set(id, k)
    k.catch(() => schluesselCache.delete(id))
  }
  return k
}

export function neuesSalz(): string {
  return zuBase64(crypto.getRandomValues(new Uint8Array(16)))
}

// MARK: Ver- und Entschlüsseln

/** Wert verschlüsseln; `salz` der vorhandenen Datei weiterverwenden, damit der Schlüssel nicht neu abgeleitet werden muss */
export async function verschluesseln(wert: unknown, passphrase: string, salz = neuesSalz(), runden = RUNDEN): Promise<string> {
  const schluessel = await schluesselAbleiten(passphrase, ausBase64(salz), runden)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const klar = await packen(new TextEncoder().encode(JSON.stringify(wert)))
  const geheim = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, schluessel, klar))
  const huelle: Huelle = {
    format: 'finanzplaner-verschluesselt',
    version: 1,
    kdf: 'PBKDF2-SHA256',
    runden,
    salz,
    iv: zuBase64(iv),
    daten: zuBase64(geheim),
  }
  return JSON.stringify(huelle)
}

export function huelleLesen(text: string): Huelle {
  let h: Partial<Huelle>
  try {
    h = JSON.parse(text) as Partial<Huelle>
  } catch {
    throw new KryptoFehler('Die Sync-Datei ist beschädigt.')
  }
  if (h.format !== 'finanzplaner-verschluesselt' || typeof h.daten !== 'string' || typeof h.iv !== 'string' || typeof h.salz !== 'string') {
    throw new KryptoFehler('Die Datei im Repository ist keine Finanzplaner-Sync-Datei.')
  }
  if ((h.version ?? 1) > 1) {
    throw new KryptoFehler('Die Sync-Datei stammt von einer neueren Version. Bitte die Seite neu laden.')
  }
  return h as Huelle
}

export async function entschluesseln<T>(text: string, passphrase: string): Promise<{ wert: T; salz: string; runden: number }> {
  const h = huelleLesen(text)
  const runden = h.runden ?? RUNDEN
  const schluessel = await schluesselAbleiten(passphrase, ausBase64(h.salz), runden)
  let klar: ArrayBuffer
  try {
    klar = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ausBase64(h.iv) }, schluessel, ausBase64(h.daten))
  } catch {
    throw new KryptoFehler('Die Passphrase passt nicht zu den Daten im Repository.')
  }
  const json = new TextDecoder().decode(await entpacken(new Uint8Array(klar)))
  return { wert: JSON.parse(json) as T, salz: h.salz, runden }
}
