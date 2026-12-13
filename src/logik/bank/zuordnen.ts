/**
 * Bankumsätze → Vorschau für den Import: bereinigte Buchung, automatische Kategorie (nur Kategorien
 * der App, typische Bank-Kategorien werden vorab angelegt), doppelte Buchungen und Buchungen aus
 * Daueraufträgen erkennen.
 */
import {
  anzeigeTitel, BARGELD, FALLBACK, GIROKONTO, istUmbuchung, kontoVon, neueKennung, UMBUCHUNG,
  type Buchung, type BuchungsTyp, type Dauerauftrag, type Einheit, type Kategorie, type Konto, type Zeitpunkt,
} from '../../daten/modelle'
import type { Cent } from '../geld'
import { tagesAnfang } from '../datum'
import { termine } from '../planer'
import { freieFarbe } from '../kategorien'
import { normalisiert, THEMEN, themaPasstZu, verlaufAus, vorschlagen, type Thema } from '../vorschlag'
import { artVon, istSparkonto, kontoName, wirkung } from '../konten'
import { bezeichnungFuer, notizFuer } from './bereinigen'
import { nummerNormal } from './erkennung'
import type { BankDatei, Bankumsatz } from './sparkasse'

/** sicher: aus deinen früheren Buchungen · wahrscheinlich: Stichwort/Name · pruefen: „Sonstiges“ */
export type Sicherheit = 'sicher' | 'wahrscheinlich' | 'pruefen'
/**
 * neu · doppelt (schon da) · dauerauftrag (vom Dauerauftrag schon eingetragen) ·
 * betrag (passt zu einem Dauerauftrag, nur der Betrag ist anders) · aehnlich (gleicher Betrag, anderer Name)
 */
export type Status = 'neu' | 'doppelt' | 'dauerauftrag' | 'betrag' | 'aehnlich'

/** Verbindung eines Bankumsatzes mit einem Dauerauftrag */
export interface AuftragsBezug {
  kennung: string
  /** Name des Dauerauftrags (Anzeige) */
  titel: string
  /** Buchung des Dauerauftrags, die durch den Bankumsatz ersetzt wird (null = als neue Buchung dazu) */
  ersetzt: string | null
  /** bisheriger Betrag des Dauerauftrags */
  betragAlt: Cent
  /** Betrag des Dauerauftrags auf den Bankbetrag ändern */
  anpassen: boolean
  /** vom Import erkannt (sonst von Hand zugeordnet) */
  automatisch: boolean
}

/** Rhythmus für einen neuen Dauerauftrag (z. B. für ein Abo) */
export interface NeuerAuftrag {
  intervall: number
  einheit: Einheit
}

export interface Posten {
  nr: number
  buchung: Buchung
  status: Status
  sicherheit: Sicherheit
  /** wird beim Übernehmen angelegt bzw. angewendet */
  aktiv: boolean
  hinweis?: string
  /** gehört zu diesem Dauerauftrag */
  bezug: AuftragsBezug | null
  /** daraus einen neuen Dauerauftrag anlegen */
  neuerAuftrag: NeuerAuftrag | null
  /** eigenes Konto, auf dem der Umsatz passiert ist (Kennung) */
  konto: string
  /** Typ, Kategorie und Sicherheit als normale Buchung – zum Zurückschalten, wenn keine Umbuchung */
  normal: { typ: BuchungsTyp; kategorie: string; sicherheit: Sicherheit }
  /** warum als Umbuchung erkannt (Anzeige) */
  umbuchungGrund?: string
  /** Nur im Speicher: Kontonummern des eigenen Kontos und der Gegenseite (für die Kontoerkennung, nie gespeichert) */
  nummern: { konto: string; gegen: string }
}

/** Konten für den Import: welches eigene Konto zu einem Umsatz gehört, welche Gegenkonten eigene sind */
export interface KontoKontext {
  /** alle Konten (inkl. der beim Import neu angelegten) */
  konten: Konto[]
  /** Kennung des Kontos, von dem der Umsatz stammt (aus dem Auftragskonto) */
  kontoVon: (u: Bankumsatz) => string
  /** Kontonummer (vereinheitlicht) → Kennung eines eigenen Kontos */
  eigene: ReadonlyMap<string, string>
}

const NUR_GIRO: KontoKontext = { konten: [], kontoVon: () => GIROKONTO, eigene: new Map() }

export interface BankVorschau {
  posten: Posten[]
  /** typische Bank-Kategorien, die es noch nicht gibt – werden beim Übernehmen angelegt */
  neueKategorien: Kategorie[]
  /** Kategorien inkl. der neuen (für die Auswahl in der Vorschau) */
  kategorien: Kategorie[]
  von: Zeitpunkt | null
  bis: Zeitpunkt | null
  vorgemerkt: number
  fremdwaehrung: number
  fehlerhafteZeilen: number[]
  inCent: boolean
  /** vorhandene Daueraufträge (zum Zuordnen) */
  auftraege: Dauerauftrag[]
  /** vorhandene Buchungen aus Daueraufträgen, die noch keinem Umsatz zugeordnet sind */
  auftragsBuchungen: Buchung[]
  /** Konten für Umbuchungen */
  konten: Konto[]
}

interface Bestand {
  buchungen: Buchung[]
  auftraege: Dauerauftrag[]
  kategorien: Kategorie[]
}

const TAG = 86_400_000
/** Betragsabweichung, die bei kleinen Beträgen immer noch als „derselbe Dauerauftrag“ gilt (40 €) */
const MAX_ABWEICHUNG = 4000

// MARK: - Standard-Kategorien für Bankfälle

/** Themen, die beim Bank-Import vorab als Kategorie angelegt werden (wenn es sie noch nicht gibt) */
export const BANK_STANDARD: readonly string[] = [
  'Bargeld', 'Steuern & Gebühren', 'Nebenkosten', 'Handy & Internet', 'Restaurant', 'Drogerie', 'Zinsen & Dividenden',
]

function themaNamens(name: string): Thema {
  const t = THEMEN.find((x) => x.name === name)
  if (!t) throw new Error(`Thema fehlt: ${name}`)
  return t
}

function gibtEsSchon(kategorien: readonly Kategorie[], th: Thema): boolean {
  return kategorien.some((k) => k.typ === th.typ && themaPasstZu(th, normalisiert(k.name)))
}

/** Neue Kategorie vor „Sonstiges“ des Typs einsortieren */
function einsortieren(liste: Kategorie[], k: Kategorie): Kategorie[] {
  const i = liste.findIndex((x) => x.typ === k.typ && x.name === FALLBACK)
  if (i < 0) return [...liste, k]
  return [...liste.slice(0, i), k, ...liste.slice(i)]
}

export function bankStandardErgaenzen(kategorien: readonly Kategorie[]): { liste: Kategorie[]; neu: Kategorie[] } {
  let liste = [...kategorien]
  const neu: Kategorie[] = []
  for (const name of BANK_STANDARD) {
    const th = themaNamens(name)
    if (gibtEsSchon(liste, th)) continue
    const k: Kategorie = { id: neueKennung(), name: th.name, typ: th.typ, symbol: th.symbol, farbe: freieFarbe(liste, th.typ) }
    liste = einsortieren(liste, k)
    neu.push(k)
  }
  return { liste, neu }
}

// MARK: - Kategorie

/** Buchungstext der Bank → Thema */
const BUCHUNGSTEXT: [RegExp, string][] = [
  [/bargeld|geldautomat|auszahlung/i, 'Bargeld'],
  [/entgelt|abschluss|kontof|geb[üu]hr/i, 'Steuern & Gebühren'],
  [/zins|dividende|ertrag|aussch[üu]ttung|wertpapier/i, 'Zinsen & Dividenden'],
  [/lohn|gehalt|bez[üu]ge/i, 'Gehalt'],
  [/rente/i, 'Rente'],
]

function vorhandeneZuThema(kategorien: readonly Kategorie[], name: string, typ: BuchungsTyp): string | null {
  const th = THEMEN.find((x) => x.name === name && x.typ === typ)
  if (!th) return null
  return kategorien.find((k) => k.typ === typ && k.name !== FALLBACK && themaPasstZu(th, normalisiert(k.name)))?.name ?? null
}

/** Thema ohne eigene Kategorie → verwandte vorhandene (z. B. Fitnessstudio → Freizeit, solange es keine Kategorie „Sport“ gibt) */
const VERWANDT: Record<string, string> = { Sport: 'Freizeit', Reisen: 'Freizeit' }

function verwandteKategorie(v: ReturnType<typeof vorschlagen>, typ: BuchungsTyp, kategorien: readonly Kategorie[]): string | null {
  if (v?.art !== 'neu' || !(v.name in VERWANDT)) return null
  return vorhandeneZuThema(kategorien, VERWANDT[v.name], typ)
}

export function kategorieFuer(
  titel: string,
  notiz: string,
  buchungstext: string,
  typ: BuchungsTyp,
  verlauf: ReturnType<typeof verlaufAus>,
  kategorien: readonly Kategorie[],
): { kategorie: string; sicherheit: Sicherheit } {
  // 1. Bezeichnung (früheres Verhalten, Kategoriename, Händler-Stichwörter)
  const a = vorschlagen(titel, typ, verlauf, kategorien)
  if (a?.art === 'vorhanden') return { kategorie: a.name, sicherheit: a.grund === 'verlauf' ? 'sicher' : 'wahrscheinlich' }
  const nah = verwandteKategorie(a, typ, kategorien)
  if (nah) return { kategorie: nah, sicherheit: 'wahrscheinlich' }
  // 2. Buchungstext der Bank (Gehalt, Abschluss, Geldautomat …)
  for (const [muster, thema] of BUCHUNGSTEXT) {
    if (!muster.test(buchungstext)) continue
    const k = vorhandeneZuThema(kategorien, thema, typ)
    if (k) return { kategorie: k, sicherheit: 'wahrscheinlich' }
  }
  // 3. Kerninhalt des Verwendungszwecks
  if (notiz !== '') {
    const b = vorschlagen(notiz, typ, verlauf, kategorien)
    if (b?.art === 'vorhanden') return { kategorie: b.name, sicherheit: 'wahrscheinlich' }
    const nahB = verwandteKategorie(b, typ, kategorien)
    if (nahB) return { kategorie: nahB, sicherheit: 'wahrscheinlich' }
  }
  return { kategorie: FALLBACK, sicherheit: 'pruefen' }
}

// MARK: - Vorschau

const datumKurz = (t: Zeitpunkt) => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })

/**
 * Zeitfenster für die automatische Erkennung: ein halber Abstand des Dauerauftrags, höchstens ein halber Monat
 * (15 Tage). Bei wöchentlichen Aufträgen bleibt es bei wenigen Tagen.
 */
function fenster(a: Pick<Dauerauftrag, 'intervall' | 'einheit'> | undefined): number {
  return a ? Math.min(15 * TAG, spielraum(a)) : 5 * TAG
}

const euroKurz = (c: Cent) => `${(c / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`

/** Wörter ab 3 Buchstaben (normalisiert) */
const woerter = (t: string) => new Set(normalisiert(t).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3))

/**
 * Gehört der Bankumsatz (trotz anderem Betrag) zur Buchung des Dauerauftrags? Der Betrag darf
 * höchstens um die Hälfte (oder um bis zu 40 €) abweichen, und Kategorie oder Name müssen passen – oder derselbe Name
 * wurde früher schon diesem Dauerauftrag zugeordnet.
 */
function passtZumAuftrag(geplant: Buchung, bank: Buchung, alle: readonly Buchung[]): boolean {
  const verhaeltnis = bank.betrag / Math.max(geplant.betrag, 1)
  const imRahmen = (verhaeltnis >= 0.5 && verhaeltnis <= 2) || Math.abs(bank.betrag - geplant.betrag) <= MAX_ABWEICHUNG
  if (!imRahmen) return false
  if (geplant.kategorie === bank.kategorie && bank.kategorie !== FALLBACK) return true
  const a = woerter(geplant.titel)
  for (const w of woerter(bank.titel)) if (a.has(w)) return true
  const name = normalisiert(bank.titel)
  return alle.some((b) => b.dauerauftragID === geplant.dauerauftragID && normalisiert(b.titel) === name)
}

// MARK: - Umbuchungen

const UMBUCHUNG_WORT = /umbuchung|[üu]bertrag|sparen|sparplan|sparrate|tagesgeld|sparkonto|r[üu]cklage/i
const ABHEBUNG = /bargeld|geldautomat|auszahlung/i
const ERTRAG = /zins|steuer|abschluss|entgelt|geb[üu]hr|pr[äa]mie/i

/** Umbuchung zwischen eigenen Konten aus Sicht des Kontos `konto`: Abfluss → nach `gegen`, Zufluss → von `gegen` */
function alsUmbuchung(b: Buchung, konto: string, abfluss: boolean, gegen: string): Buchung {
  const von = abfluss ? konto : gegen
  const nach = abfluss ? gegen : konto
  const { konto: _k, gegenkonto: _g, ...rest } = b
  return { ...rest, typ: 'Ausgabe', kategorie: UMBUCHUNG, ...(von !== GIROKONTO ? { konto: von } : {}), gegenkonto: nach }
}

/** Normale Buchung auf dem Konto (ohne Umbuchung) */
function alsNormal(b: Buchung, konto: string, typ: BuchungsTyp, kategorie: string): Buchung {
  const { konto: _k, gegenkonto: _g, ...rest } = b
  return { ...rest, typ, kategorie, ...(konto !== GIROKONTO ? { konto } : {}) }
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
function umbuchungenGelernt(buchungen: readonly Buchung[]): Map<string, string> {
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
function umbuchungErkennen(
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
    return { ...p, buchung: alsUmbuchung(p.buchung, p.konto, abfluss, gegen), sicherheit: 'sicher', umbuchungGrund: undefined, neuerAuftrag: null }
  })
}

// MARK: - Vorschau

export function bankVorschau(datei: BankDatei, bestand: Bestand, jetzt: Zeitpunkt = Date.now(), ctx: KontoKontext = NUR_GIRO): BankVorschau {
  const { liste: kategorien, neu: neueKategorien } = bankStandardErgaenzen(bestand.kategorien)
  const verlauf = verlaufAus(bestand.buchungen, jetzt)
  const gelernt = umbuchungenGelernt(bestand.buchungen)
  const namen = namenGelernt(bestand.buchungen)

  // Vorhandene Buchungen zum Abgleich – je betroffenem Konto (Umbuchungen betreffen zwei)
  const vorhanden = new Map<string, Buchung[]>()
  for (const b of bestand.buchungen) {
    for (const k of istUmbuchung(b) ? [kontoVon(b), b.gegenkonto!] : [kontoVon(b)]) {
      const s = `${k}|${tagesAnfang(b.datum)}|${wirkung(b, k)}|${normalisiert(b.titel)}`
      vorhanden.set(s, [...(vorhanden.get(s) ?? []), b])
    }
  }
  const ausAuftraegen = bestand.buchungen.filter((b) => b.dauerauftragID !== null)
  /** schon einem Umsatz zugeordnet – je Konto, denn eine Umbuchung erscheint in beiden Kontoauszügen */
  const vergeben = new Set<string>()
  const genutzt = new Set<string>()
  const auftragName = new Map(bestand.auftraege.map((a) => [a.kennung, anzeigeTitel(a)]))
  const auftraegeNach = new Map(bestand.auftraege.map((a) => [a.kennung, a]))
  /** in diesem Import schon als Umbuchung vorgesehen (für die Gegenbuchung im anderen Konto derselben Datei) */
  const importUmbuchungen: Buchung[] = []

  const posten: Posten[] = datei.umsaetze
    .slice()
    .sort((a, b) => a.datum - b.datum)
    .map((u, nr): Posten => {
      const konto = ctx.kontoVon(u)
      const nummern = { konto: u.auftragskonto ?? '', gegen: u.gegenkonto ?? '' }
      const typ: BuchungsTyp = u.betrag < 0 ? 'Ausgabe' : 'Einnahme'
      const erkannt = bezeichnungFuer(u)
      const titel = namen.get(normalisiert(erkannt.titel)) ?? erkannt.titel
      const rest = notizFuer(u.zweck, erkannt.titel)
      const notiz = erkannt.firma ? (rest ? `${erkannt.firma} · ${rest}` : erkannt.firma) : rest
      const { kategorie, sicherheit } = kategorieFuer(titel, notiz, u.buchungstext, typ, verlauf, kategorien)
      const normal = { typ, kategorie, sicherheit }
      const buchung: Buchung = alsNormal({
        kennung: neueKennung(), titel, betrag: Math.abs(u.betrag), datum: tagesAnfang(u.datum), typ, kategorie, notiz,
        wiederkehrend: false, dauerauftragID: null, bankName: erkannt.titel,
      }, konto, typ, kategorie)
      const basis = { nr, konto, normal, nummern, bezug: null, neuerAuftrag: null }
      /** Wirkung einer vorhandenen Buchung auf dieses Konto – passt, wenn sie gleich dem Umsatz ist */
      const w = (b: Buchung) => wirkung(b, konto)
      /** Anzeige eines schon eingetragenen Umsatzes: als Umbuchung, wenn er so eingetragen ist */
      const wieVorhanden = (b: Buchung) => (istUmbuchung(b)
        ? alsUmbuchung(buchung, konto, u.betrag < 0, u.betrag < 0 ? b.gegenkonto! : kontoVon(b))
        : buchung)
      const frei = (b: Buchung) => !vergeben.has(`${konto}|${b.kennung}`)
      const belegen = (b: Buchung) => { vergeben.add(`${konto}|${b.kennung}`); genutzt.add(b.kennung) }

      // 1. Genau diese Buchung gibt es schon (z. B. vom letzten Import)
      const gleich = (vorhanden.get(`${konto}|${buchung.datum}|${u.betrag}|${normalisiert(titel)}`) ?? []).find(frei)
      if (gleich) {
        belegen(gleich)
        return { ...basis, buchung: wieVorhanden(gleich), status: 'doppelt', sicherheit, aktiv: false, hinweis: 'Schon vorhanden' }
      }

      // 2. Vom Dauerauftrag schon eingetragen: gleiche Wirkung aufs Konto, bis ±5 Tage –
      //    oder bis zu einem halben Monat, wenn Name oder Kategorie zum Auftrag passen (Abbuchung ein paar Tage später)
      const abstand = (b: Buchung) => Math.abs(tagesAnfang(b.datum) - buchung.datum)
      const naheGenug = (b: Buchung) => abstand(b) <= 5 * TAG
        || (abstand(b) <= fenster(auftraegeNach.get(b.dauerauftragID!)) && passtZumAuftrag(b, buchung, bestand.buchungen))
      const naechster = (liste: Buchung[]) => liste.sort((x, y) => abstand(x) - abstand(y))[0]
      const treffer = naechster(ausAuftraegen.filter((b) => frei(b) && w(b) === u.betrag && naheGenug(b)))
      if (treffer) {
        belegen(treffer)
        const name = auftragName.get(treffer.dauerauftragID!) ?? anzeigeTitel(treffer)
        return { ...basis, buchung: wieVorhanden(treffer), status: 'dauerauftrag', sicherheit, aktiv: false, hinweis: `Gehört zum Dauerauftrag „${name}“` }
      }

      // 3. Passt zu einem Dauerauftrag, nur der Betrag ist anders (Preiserhöhung, neue Miete …) – gleiches Zeitfenster
      const anders = naechster(ausAuftraegen.filter((b) => frei(b) && Math.sign(w(b)) === Math.sign(u.betrag) && w(b) !== u.betrag
        && abstand(b) <= Math.max(5 * TAG, fenster(auftraegeNach.get(b.dauerauftragID!)))
        && passtZumAuftrag(b, buchung, bestand.buchungen)))
      const auftrag = anders && bestand.auftraege.find((a) => a.kennung === anders.dauerauftragID)
      if (anders && auftrag) {
        belegen(anders)
        return {
          ...basis, buchung: wieAuftrag(buchung, auftrag), status: 'betrag', sicherheit: 'sicher', aktiv: true,
          hinweis: `Eingetragen waren ${euroKurz(anders.betrag)} am ${datumKurz(anders.datum)}`,
          bezug: { kennung: auftrag.kennung, titel: anzeigeTitel(auftrag), ersetzt: anders.kennung, betragAlt: auftrag.betrag, anpassen: true, automatisch: true },
        }
      }

      // 4. Gleiche Wirkung am selben oder nächsten Tag, aber anderer Name – vielleicht von Hand eingetragen.
      //    Eine schon eingetragene Umbuchung (z. B. vom anderen Konto) darf bis zu 3 Tage abweichen.
      const aehnlich = bestand.buchungen.find((b) => frei(b) && w(b) === u.betrag
        && abstand(b) <= (istUmbuchung(b) ? 3 * TAG : TAG))
      if (aehnlich) {
        belegen(aehnlich)
        if (istUmbuchung(aehnlich)) {
          return {
            ...basis, buchung: wieVorhanden(aehnlich),
            status: 'doppelt', sicherheit: 'sicher', aktiv: false,
            hinweis: `Umbuchung „${anzeigeTitel(aehnlich)}“ vom ${datumKurz(aehnlich.datum)} ist schon eingetragen`,
          }
        }
        return {
          ...basis, buchung, status: 'aehnlich', sicherheit, aktiv: false,
          hinweis: `Vielleicht schon eingetragen: „${anzeigeTitel(aehnlich)}“ am ${datumKurz(aehnlich.datum)}`,
        }
      }

      // 5. Umbuchung zwischen eigenen Konten?
      const um = umbuchungErkennen(u, konto, titel, ctx, gelernt)
      if (um) {
        const b = alsUmbuchung(buchung, konto, u.betrag < 0, um.gegen)
        // Gegenbuchung derselben Umbuchung aus dem anderen Konto derselben Datei
        const spiegel = importUmbuchungen.find((x) => kontoVon(x) === kontoVon(b) && x.gegenkonto === b.gegenkonto
          && x.betrag === b.betrag && Math.abs(x.datum - b.datum) <= 3 * TAG)
        if (spiegel) {
          importUmbuchungen.splice(importUmbuchungen.indexOf(spiegel), 1)
          return { ...basis, buchung: b, status: 'doppelt', sicherheit: 'sicher', aktiv: false, hinweis: 'Gegenbuchung – die Umbuchung steht schon beim anderen Konto' }
        }
        importUmbuchungen.push(b)
        return { ...basis, buchung: b, status: 'neu', sicherheit: um.sicherheit, aktiv: true, umbuchungGrund: um.grund }
      }

      return { ...basis, buchung, status: 'neu', sicherheit, aktiv: true }
    })

  const daten = datei.umsaetze.map((u) => u.datum)
  return {
    posten,
    neueKategorien,
    kategorien,
    von: daten.length ? Math.min(...daten) : null,
    bis: daten.length ? Math.max(...daten) : null,
    vorgemerkt: datei.vorgemerkt,
    fremdwaehrung: datei.fremdwaehrung,
    fehlerhafteZeilen: datei.fehlerhafteZeilen,
    inCent: datei.inCent,
    auftraege: bestand.auftraege,
    auftragsBuchungen: ausAuftraegen.filter((b) => !genutzt.has(b.kennung)),
    konten: ctx.konten,
  }
}

/** Buchung bekommt Kategorie (bzw. bei Umbuchungs-Aufträgen die Konten) des Dauerauftrags */
function wieAuftrag(b: Buchung, a: Dauerauftrag): Buchung {
  if (!istUmbuchung(a)) return { ...b, kategorie: a.kategorie }
  const { konto: _k, gegenkonto: _g, ...rest } = b
  return { ...rest, typ: 'Ausgabe', kategorie: UMBUCHUNG, ...(a.konto ? { konto: a.konto } : {}), gegenkonto: a.gegenkonto }
}

// MARK: - Dauerauftrag zuordnen / anlegen

/** Wie weit die Buchung eines Dauerauftrags vom Bankdatum entfernt sein darf: ein halber Abstand, mindestens 3 Tage */
function spielraum(a: Pick<Dauerauftrag, 'intervall' | 'einheit'>): number {
  const tage = { tage: 1, wochen: 7, monate: 30, jahre: 365 }[a.einheit] * Math.max(a.intervall, 1)
  return Math.max(3, Math.floor(tage / 2)) * TAG
}

/** Daueraufträge, zu denen der Posten von Hand zugeordnet werden kann (gleicher Typ und gleiche Kategorie bzw. gleiche Umbuchung) */
export function passendeAuftraege(vorschau: BankVorschau, p: Posten): Dauerauftrag[] {
  if (p.status !== 'neu' && p.status !== 'aehnlich' && !(p.bezug && !p.bezug.automatisch)) return []
  return vorschau.auftraege.filter((a) => a.typ === p.buchung.typ && a.kategorie === p.buchung.kategorie
    && (!istUmbuchung(a) || (kontoVon(a) === kontoVon(p.buchung) && a.gegenkonto === p.buchung.gegenkonto)))
}

/**
 * Posten von Hand einem Dauerauftrag zuordnen (oder mit `null` lösen). Liegt eine noch nicht zugeordnete
 * Buchung dieses Auftrags in der Nähe, wird sie durch den Bankumsatz ersetzt – sonst kommt er als neue
 * Buchung des Auftrags dazu.
 */
export function auftragZuordnen(vorschau: BankVorschau, posten: readonly Posten[], nr: number, kennung: string | null): Posten[] {
  const belegt = new Set(posten.filter((p) => p.nr !== nr && p.bezug?.ersetzt).map((p) => p.bezug!.ersetzt!))
  return posten.map((p) => {
    if (p.nr !== nr) return p
    if (kennung === null) return { ...p, bezug: null }
    const a = vorschau.auftraege.find((x) => x.kennung === kennung)
    if (!a) return p
    const naechste = vorschau.auftragsBuchungen
      .filter((b) => b.dauerauftragID === kennung && !belegt.has(b.kennung) && Math.abs(b.datum - p.buchung.datum) <= spielraum(a))
      .sort((x, y) => Math.abs(x.datum - p.buchung.datum) - Math.abs(y.datum - p.buchung.datum))[0]
    return {
      ...p,
      aktiv: true,
      sicherheit: 'sicher',
      buchung: wieAuftrag(p.buchung, a),
      neuerAuftrag: null,
      bezug: {
        kennung, titel: anzeigeTitel(a), ersetzt: naechste?.kennung ?? null, betragAlt: a.betrag,
        // nur vorausgewählt, wenn der Umsatz einen Termin ersetzt (eine Nachzahlung o. Ä. ändert den Auftrag nicht)
        anpassen: naechste !== undefined && a.betrag !== p.buchung.betrag, automatisch: false,
      },
    }
  })
}

/** Kategorien für Abos (Streaming, Mitgliedschaften …) */
export function istAboKategorie(name: string): boolean {
  return /\babo|abonnement|streaming|mitgliedschaft/.test(normalisiert(name))
}

/** Für ein Abo ohne Dauerauftrag lässt sich ein neuer Dauerauftrag anlegen */
export function aboMoeglich(vorschau: BankVorschau, p: Posten): boolean {
  if (p.bezug || (p.status !== 'neu' && p.status !== 'aehnlich')) return false
  if (!istAboKategorie(p.buchung.kategorie)) return false
  const name = normalisiert(p.buchung.titel)
  return !vorschau.auftraege.some((a) => a.typ === p.buchung.typ && normalisiert(a.titel) === name)
}

/** Rhythmus aus den Abständen der Umsätze schätzen (ohne Anhaltspunkt: monatlich) */
export function rhythmusSchaetzen(daten: readonly Zeitpunkt[]): NeuerAuftrag {
  const sortiert = [...daten].sort((a, b) => a - b)
  const abstaende = sortiert.slice(1).map((d, i) => (d - sortiert[i]) / TAG).filter((t) => t > 0).sort((a, b) => a - b)
  if (abstaende.length === 0) return { intervall: 1, einheit: 'monate' }
  const t = abstaende[Math.floor(abstaende.length / 2)]
  if (t <= 10) return { intervall: 1, einheit: 'wochen' }
  if (t <= 20) return { intervall: 2, einheit: 'wochen' }
  if (t <= 45) return { intervall: 1, einheit: 'monate' }
  if (t <= 120) return { intervall: 3, einheit: 'monate' }
  if (t <= 240) return { intervall: 6, einheit: 'monate' }
  return { intervall: 1, einheit: 'jahre' }
}

/** Gleicher Name und Typ (für Änderungen, die für alle Umsätze eines Händlers gelten) */
export function gleicheArt(a: Posten, b: Posten): boolean {
  return a.buchung.typ === b.buchung.typ && normalisiert(a.buchung.titel) === normalisiert(b.buchung.titel)
}

/** Neuen Dauerauftrag für diesen Posten und alle gleichnamigen ein- (Rhythmus) oder ausschalten (null) */
export function neuenAuftragSetzen(vorschau: BankVorschau, posten: readonly Posten[], nr: number, rhythmus: NeuerAuftrag | 'schaetzen' | null): Posten[] {
  const ziel = posten.find((p) => p.nr === nr)
  if (!ziel) return [...posten]
  const gruppe = posten.filter((p) => gleicheArt(p, ziel) && (p.nr === nr || aboMoeglich(vorschau, p)))
  const r = rhythmus === 'schaetzen' ? rhythmusSchaetzen(gruppe.map((p) => p.buchung.datum)) : rhythmus
  const nrn = new Set(gruppe.map((p) => p.nr))
  return posten.map((p) => (nrn.has(p.nr) ? { ...p, neuerAuftrag: r, aktiv: r ? true : p.aktiv } : p))
}

// MARK: - Übernehmen

export interface BankErgebnis {
  buchungen: Buchung[]
  kategorien: Kategorie[]
  auftraege: Dauerauftrag[]
  neueBuchungen: number
  /** Buchungen aus Daueraufträgen, die durch den Bankumsatz ersetzt wurden */
  ersetzteBuchungen: number
  neueKategorien: number
  /** Daueraufträge mit neuem Betrag */
  angepassteAuftraege: number
  neueAuftraege: number
}

/**
 * Übernimmt alle aktiven Posten:
 * - ohne Bezug → neue Buchung
 * - mit Bezug → ersetzt die Buchung des Dauerauftrags (Betrag/Datum der Bank) bzw. kommt als Buchung des Auftrags dazu;
 *   mit „anpassen“ bekommt der Dauerauftrag den Betrag des neuesten Umsatzes, ebenso seine späteren Buchungen mit altem Betrag
 * - mit neuem Auftrag → ein Dauerauftrag je Name (Start = erster Umsatz, eingetragen bis zum letzten)
 * Neue Standard-Kategorien werden nur angelegt, wenn eine übernommene Buchung sie benutzt – oder `alleStandard` gesetzt ist.
 */
export function bankUebernehmen(
  bestand: Bestand,
  vorschau: BankVorschau,
  posten: readonly Posten[],
  alleStandard = true,
  jetzt: Zeitpunkt = Date.now(),
): BankErgebnis {
  const aktiv = posten.filter((p) => p.aktiv)
  const benutzt = new Set(aktiv.map((p) => `${p.buchung.typ}|${p.buchung.kategorie}`))
  let kategorien = [...bestand.kategorien]
  let neueKategorien = 0
  for (const k of vorschau.neueKategorien) {
    if (!alleStandard && !benutzt.has(`${k.typ}|${k.name}`)) continue
    if (kategorien.some((x) => x.typ === k.typ && x.name.toLowerCase() === k.name.toLowerCase())) continue
    kategorien = einsortieren(kategorien, k)
    neueKategorien++
  }

  const buchungen = new Map(bestand.buchungen.map((b) => [b.kennung, b]))
  const auftraege = new Map(bestand.auftraege.map((a) => [a.kennung, a]))
  let neueBuchungen = 0, ersetzteBuchungen = 0, angepassteAuftraege = 0, neueAuftraege = 0
  const neuerBetrag = new Map<string, Posten>()   // Auftrag → neuester Posten mit „anpassen“
  const neueGruppen = new Map<string, Posten[]>()

  for (const p of aktiv) {
    const b = p.buchung
    if (p.bezug) {
      const alt = p.bezug.ersetzt ? buchungen.get(p.bezug.ersetzt) : undefined
      if (alt) {
        buchungen.set(alt.kennung, { ...alt, betrag: b.betrag, datum: b.datum, notiz: alt.notiz || b.notiz })
        ersetzteBuchungen++
      } else {
        const k = neueKennung()
        buchungen.set(k, { ...b, kennung: k, dauerauftragID: p.bezug.kennung })
        neueBuchungen++
      }
      if (p.bezug.anpassen && b.betrag !== p.bezug.betragAlt) {
        const vorher = neuerBetrag.get(p.bezug.kennung)
        if (!vorher || vorher.buchung.datum <= b.datum) neuerBetrag.set(p.bezug.kennung, p)
      }
    } else if (p.neuerAuftrag) {
      const s = `${b.typ}|${normalisiert(b.titel)}`
      neueGruppen.set(s, [...(neueGruppen.get(s) ?? []), p])
    } else {
      const k = neueKennung()
      buchungen.set(k, { ...b, kennung: k })
      neueBuchungen++
    }
  }

  // Neuer Betrag für Daueraufträge – auch spätere, schon eingetragene Termine mit dem alten Betrag
  const ersetzt = new Set(aktiv.map((p) => p.bezug?.ersetzt).filter((k): k is string => !!k))
  for (const [kennung, p] of neuerBetrag) {
    const a = auftraege.get(kennung)
    if (!a) continue
    auftraege.set(kennung, { ...a, betrag: p.buchung.betrag })
    angepassteAuftraege++
    for (const b of buchungen.values()) {
      if (b.dauerauftragID === kennung && b.datum > p.buchung.datum && b.betrag === a.betrag && !ersetzt.has(b.kennung)) {
        buchungen.set(b.kennung, { ...b, betrag: p.buchung.betrag })
      }
    }
  }

  // Neue Daueraufträge (z. B. Abos)
  for (const gruppe of neueGruppen.values()) {
    const sortiert = [...gruppe].sort((x, y) => x.buchung.datum - y.buchung.datum)
    const erster = sortiert[0].buchung, letzter = sortiert[sortiert.length - 1]
    const r = letzter.neuerAuftrag!
    const a: Dauerauftrag = {
      kennung: neueKennung(), titel: letzter.buchung.titel, betrag: letzter.buchung.betrag, typ: erster.typ,
      kategorie: letzter.buchung.kategorie, notiz: '', start: erster.datum, intervall: Math.max(1, r.intervall), einheit: r.einheit,
      endeArt: 'nie', ende: erster.datum, anzahl: 12, pausiert: false, gebuchtBis: null, erstelltAm: jetzt,
    }
    // Eingetragen bis zum Termin des letzten Umsatzes (Bankdatum kann ein paar Tage abweichen)
    a.gebuchtBis = termine(a, null, letzter.buchung.datum + spielraum(a)).at(-1) ?? letzter.buchung.datum
    auftraege.set(a.kennung, a)
    neueAuftraege++
    for (const p of sortiert) {
      const k = neueKennung()
      buchungen.set(k, { ...p.buchung, kennung: k, dauerauftragID: a.kennung })
      neueBuchungen++
    }
  }

  return {
    buchungen: [...buchungen.values()], kategorien, auftraege: [...auftraege.values()],
    neueBuchungen, ersetzteBuchungen, neueKategorien, angepassteAuftraege, neueAuftraege,
  }
}

// MARK: - Konten der Datei

/** Ein Auftragskonto der Datei (eine Datei kann Umsätze mehrerer eigener Konten enthalten) */
export interface Auszug {
  /** Kontonummer – nur im Speicher; leer, wenn die Datei keine enthält */
  nummer: string
  anzahl: number
  /** wiedererkanntes eigenes Konto (Kennung) */
  erkannt: string | null
}

/** Auftragskonten der Datei, das mit den meisten Umsätzen zuerst */
export function auszuege(datei: BankDatei, treffer: ReadonlyMap<string, string>): Auszug[] {
  const anzahl = new Map<string, number>()
  for (const u of datei.umsaetze) {
    const n = nummerNormal(u.auftragskonto ?? '')
    anzahl.set(n, (anzahl.get(n) ?? 0) + 1)
  }
  return [...anzahl].map(([nummer, n]) => ({ nummer, anzahl: n, erkannt: treffer.get(nummer) ?? null }))
    .sort((a, b) => b.anzahl - a.anzahl)
}

/**
 * Vorauswahl: erkannte Konten wie erkannt. Sonst das größte unbekannte Auftragskonto als Girokonto – wenn das
 * Girokonto weder erkannt wurde noch schon eine gespeicherte Nummer hat –, alle übrigen als neues Konto (`null`).
 */
export function startWahl(liste: readonly Auszug[], konten: readonly Konto[]): Map<string, string | null> {
  const wahl = new Map<string, string | null>()
  const giro = konten.find((k) => k.kennung === GIROKONTO)
  let giroFrei = !liste.some((a) => a.erkannt === GIROKONTO) && (giro?.erkennung.length ?? 0) === 0
  for (const a of liste) {
    if (a.erkannt) wahl.set(a.nummer, a.erkannt)
    else if (giroFrei || a.nummer === '') { wahl.set(a.nummer, GIROKONTO); giroFrei = false }
    else wahl.set(a.nummer, null)
  }
  return wahl
}

/** Das andere Konto einer Umbuchung aus Sicht des Postens (null = keine Umbuchung) */
export function umbuchungGegen(p: Posten): string | null {
  if (!istUmbuchung(p.buchung)) return null
  return kontoVon(p.buchung) === p.konto ? p.buchung.gegenkonto! : kontoVon(p.buchung)
}
