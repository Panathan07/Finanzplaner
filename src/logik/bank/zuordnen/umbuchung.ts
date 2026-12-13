/** Bank-Import: Umbuchungen erkennen, Namen und Ziele lernen */
import {
  BARGELD, GIROKONTO, istUmbuchung, kontoVon, UMBUCHUNG, type Buchung, type BuchungsTyp, type Konto,
} from '../../../daten/modelle'
import { normalisiert } from '../../vorschlag'
import { artVon, istSparkonto, kontoName } from '../../konten'
import { nummerNormal } from '../erkennung'
import type { Bankumsatz } from '../sparkasse'
import { type BankVorschau, type KontoKontext, type Posten, type Sicherheit } from './typen'
import { depotFuer, depotUmsatz } from './depot'

const UMBUCHUNG_WORT = /umbuchung|[üu]bertrag|sparen|sparplan|sparrate|tagesgeld|sparkonto|r[üu]cklage/i
const ABHEBUNG = /bargeld|geldautomat|auszahlung/i
const ERTRAG = /zins|steuer|abschluss|entgelt|geb[üu]hr|pr[äa]mie/i

/** Umbuchung zwischen eigenen Konten aus Sicht des Kontos `konto`: Abfluss → nach `gegen`, Zufluss → von `gegen` */
export function alsUmbuchung(b: Buchung, konto: string, abfluss: boolean, gegen: string): Buchung {
  const von = abfluss ? konto : gegen
  const nach = abfluss ? gegen : konto
  const { konto: _k, gegenkonto: _g, ...rest } = b
  return { ...rest, typ: 'Ausgabe', kategorie: UMBUCHUNG, ...(von !== GIROKONTO ? { konto: von } : {}), gegenkonto: nach }
}

/** Normale Buchung auf dem Konto (ohne Umbuchung) – ein Wertpapier bleibt nur bei Einnahmen (Dividende) */
export function alsNormal(b: Buchung, konto: string, typ: BuchungsTyp, kategorie: string): Buchung {
  const { konto: _k, gegenkonto: _g, stueck: _s, wertpapier, ...rest } = b
  return {
    ...rest, typ, kategorie, ...(konto !== GIROKONTO ? { konto } : {}),
    ...(typ === 'Einnahme' && wertpapier ? { wertpapier } : {}),
  }
}

/**
 * Umbenennungen lernen: erkannte Bezeichnung (normalisiert) → deine Bezeichnung.
 * Bei mehreren Buchungen derselben Gegenseite zählt die jüngste.
 */
export function namenGelernt(buchungen: readonly Buchung[]): Map<string, string> {
  const m = new Map<string, string>()
  for (const b of [...buchungen].sort((a, c) => a.datum - c.datum)) {
    if (b.bankName) m.set(normalisiert(b.bankName), b.titel)
  }
  for (const [erkannt, titel] of m) if (normalisiert(titel) === erkannt) m.delete(erkannt)
  return m
}

/**
 * Neue Bezeichnung für diesen Posten und alle neuen derselben Gegenseite (gleiche erkannte Bezeichnung).
 * Beim nächsten Import wird sie über `bankName` wiedererkannt.
 */
export function titelSetzen(posten: readonly Posten[], nr: number, titel: string): Posten[] {
  const neu = titel.trim().replace(/\s+/g, ' ')
  const ziel = posten.find((p) => p.nr === nr)
  if (!ziel || neu === '') return [...posten]
  const erkannt = ziel.buchung.bankName ? normalisiert(ziel.buchung.bankName) : null
  return posten.map((p) => {
    const gruppe = p.nr === nr || (erkannt !== null && (p.status === 'neu' || p.status === 'aehnlich')
      && !!p.buchung.bankName && normalisiert(p.buchung.bankName) === erkannt)
    return gruppe ? { ...p, buchung: { ...p.buchung, titel: neu } } : p
  })
}

/** Gelernte Umbuchungen: Konto|Richtung|Bezeichnung → anderes Konto */
export function umbuchungenGelernt(buchungen: readonly Buchung[]): Map<string, string> {
  const m = new Map<string, string>()
  for (const b of buchungen) {
    if (!istUmbuchung(b)) continue
    const name = normalisiert(b.titel)
    if (name === '') continue
    m.set(`${kontoVon(b)}|-|${name}`, b.gegenkonto!)
    m.set(`${b.gegenkonto}|+|${name}`, kontoVon(b))
  }
  return m
}

/** Ist der Umsatz eine Umbuchung zwischen eigenen Konten? Gegenkonto (Kennung) mit Grund – oder null */
export function umbuchungErkennen(
  u: Bankumsatz, konto: string, titel: string, ctx: KontoKontext, gelernt: Map<string, string>,
): { gegen: string; grund: string; sicherheit: Sicherheit } | null {
  const andere = ctx.konten.filter((k) => k.kennung !== konto && !k.archiviert)
  const gibt = (kennung: string) => andere.some((k) => k.kennung === kennung)
  const abfluss = u.betrag < 0
  // 1. Gegenkonto ist ein eigenes Konto (Kontonummer wiedererkannt)
  const eigen = u.gegenkonto ? ctx.eigene.get(nummerNormal(u.gegenkonto)) : undefined
  if (eigen && eigen !== konto) return { gegen: eigen, grund: `Gegenkonto ist dein Konto „${kontoName(eigen, ctx.konten)}“`, sicherheit: 'sicher' }
  // 2. Wie bei früheren Umbuchungen mit derselben Bezeichnung
  const frueher = gelernt.get(`${konto}|${abfluss ? '-' : '+'}|${normalisiert(titel)}`)
  if (frueher && gibt(frueher)) return { gegen: frueher, grund: 'wie bei früheren Umbuchungen', sicherheit: 'sicher' }
  const art = artVon(konto, ctx.konten)
  // 3. Broker oder Fondsgesellschaft (S Broker, Deka …): Kauf/Sparplan → ins Depot, Verkauf → zurück
  const depotFall = art === 'depot' ? null : depotUmsatz(u)
  if (depotFall) {
    // Dividenden und Gebühren sind keine Umbuchung – und ohne Depot auch nicht etwa aufs Tagesgeld
    if (depotFall.art !== 'kauf' && depotFall.art !== 'verkauf') return null
    const ziel = depotFuer(depotFall.anbieter, andere)
    if (!ziel) return null
    const was = depotFall.art === 'kauf' ? 'Wertpapierkauf' : 'Wertpapierverkauf'
    return {
      gegen: ziel.depot,
      grund: `${was}${depotFall.anbieter ? ` bei ${depotFall.anbieter}` : ''}${ziel.sicher ? '' : ' – welches Depot? Bitte prüfen'}`,
      sicherheit: ziel.sicher ? 'sicher' : 'pruefen',
    }
  }
  // 3. Abhebung am Geldautomaten → Bargeld
  if (abfluss && art === 'giro' && ABHEBUNG.test(u.buchungstext) && gibt(BARGELD)) {
    return { gegen: BARGELD, grund: 'Abhebung', sicherheit: 'sicher' }
  }
  // 4. Auf dem Tagesgeld ist (außer Zinsen und Gebühren) fast alles eine Umbuchung vom/zum Girokonto
  if (istSparkonto(art) && !ERTRAG.test(`${u.buchungstext} ${u.zweck}`)) {
    const alltag = andere.filter((k) => k.art === 'giro')
    if (alltag.length === 1) return { gegen: alltag[0].kennung, grund: 'Bewegung auf dem Sparkonto', sicherheit: 'wahrscheinlich' }
  }
  // 5. Stichwort (Übertrag, Sparrate …) und genau ein passendes Konto
  if (UMBUCHUNG_WORT.test(`${u.buchungstext} ${u.zweck} ${titel}`)) {
    const ziele = andere.filter((k) => k.art !== 'bar' && istSparkonto(k.art) !== istSparkonto(art))
    if (ziele.length === 1) return { gegen: ziele[0].kennung, grund: 'Stichwort im Verwendungszweck', sicherheit: 'wahrscheinlich' }
  }
  return null
}

/** Konten, mit denen der Posten eine Umbuchung sein kann */
export function umbuchungsZiele(vorschau: BankVorschau, p: Posten): Konto[] {
  return vorschau.konten.filter((k) => k.kennung !== p.konto && !k.archiviert)
}

/**
 * Posten als Umbuchung mit `gegen` markieren (null = normale Buchung) – auch alle gleichnamigen neuen Posten
 * desselben Kontos in derselben Richtung.
 */
export function umbuchungSetzen(posten: readonly Posten[], nr: number, gegen: string | null): Posten[] {
  const ziel = posten.find((p) => p.nr === nr)
  if (!ziel) return [...posten]
  const name = normalisiert(ziel.buchung.titel)
  return posten.map((p) => {
    const gruppe = p.nr === nr || (p.konto === ziel.konto && p.normal.typ === ziel.normal.typ && p.status === 'neu'
      && !p.bezug && normalisiert(p.buchung.titel) === name)
    if (!gruppe) return p
    const abfluss = p.normal.typ === 'Ausgabe'
    if (gegen === null) {
      return { ...p, buchung: alsNormal(p.buchung, p.konto, p.normal.typ, p.normal.kategorie), sicherheit: p.normal.sicherheit, umbuchungGrund: undefined }
    }
    // Anderes Ziel → das erkannte Wertpapier (samt Stückzahl) gehört nicht mehr dazu
    const bisher = istUmbuchung(p.buchung) ? (kontoVon(p.buchung) === p.konto ? p.buchung.gegenkonto : kontoVon(p.buchung)) : null
    const { wertpapier: _w, stueck: _s, ...ohne } = p.buchung
    const buchung = alsUmbuchung(bisher === gegen ? p.buchung : ohne, p.konto, abfluss, gegen)
    return { ...p, buchung, sicherheit: 'sicher', umbuchungGrund: undefined, neuerAuftrag: null }
  })
}
