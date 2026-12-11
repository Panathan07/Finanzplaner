/**
 * Minimaler ZIP-Schreiber (ohne Kompression, „stored“) – reicht für .xlsx und .ods.
 * Läuft synchron, damit das Teilen-Menü direkt nach dem Tippen geöffnet werden kann.
 */

const crcTabelle = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

export function crc32(daten: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < daten.length; i++) c = crcTabelle[(c ^ daten[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

export interface ZipEintrag {
  name: string
  inhalt: string | Uint8Array
}

/** DOS-Zeitstempel (lokale Zeit) */
function dosZeit(d: Date): [number, number] {
  const zeit = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)
  const datum = ((Math.max(d.getFullYear(), 1980) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  return [zeit, datum]
}

export function zip(eintraege: ZipEintrag[], jetzt = new Date()): Uint8Array<ArrayBuffer> {
  const kodierer = new TextEncoder()
  const [zeit, datum] = dosZeit(jetzt)
  const teile: Uint8Array[] = []
  const verzeichnis: Uint8Array[] = []
  let versatz = 0

  for (const e of eintraege) {
    const name = kodierer.encode(e.name)
    const daten = typeof e.inhalt === 'string' ? kodierer.encode(e.inhalt) : e.inhalt
    const crc = crc32(daten)

    const kopf = new DataView(new ArrayBuffer(30))
    kopf.setUint32(0, 0x04034b50, true)
    kopf.setUint16(4, 20, true)
    kopf.setUint16(6, 0x0800, true)          // Namen in UTF-8
    kopf.setUint16(8, 0, true)               // ohne Kompression
    kopf.setUint16(10, zeit, true)
    kopf.setUint16(12, datum, true)
    kopf.setUint32(14, crc, true)
    kopf.setUint32(18, daten.length, true)
    kopf.setUint32(22, daten.length, true)
    kopf.setUint16(26, name.length, true)
    kopf.setUint16(28, 0, true)
    teile.push(new Uint8Array(kopf.buffer), name, daten)

    const z = new DataView(new ArrayBuffer(46))
    z.setUint32(0, 0x02014b50, true)
    z.setUint16(4, 20, true)
    z.setUint16(6, 20, true)
    z.setUint16(8, 0x0800, true)
    z.setUint16(10, 0, true)
    z.setUint16(12, zeit, true)
    z.setUint16(14, datum, true)
    z.setUint32(16, crc, true)
    z.setUint32(20, daten.length, true)
    z.setUint32(24, daten.length, true)
    z.setUint16(28, name.length, true)
    z.setUint32(42, versatz, true)
    verzeichnis.push(new Uint8Array(z.buffer), name)

    versatz += 30 + name.length + daten.length
  }

  const verzeichnisGroesse = verzeichnis.reduce((s, t) => s + t.length, 0)
  const ende = new DataView(new ArrayBuffer(22))
  ende.setUint32(0, 0x06054b50, true)
  ende.setUint16(8, eintraege.length, true)
  ende.setUint16(10, eintraege.length, true)
  ende.setUint32(12, verzeichnisGroesse, true)
  ende.setUint32(16, versatz, true)

  const alle = [...teile, ...verzeichnis, new Uint8Array(ende.buffer)]
  const ergebnis = new Uint8Array(alle.reduce((s, t) => s + t.length, 0))
  let pos = 0
  for (const t of alle) { ergebnis.set(t, pos); pos += t.length }
  return ergebnis
}
