/**
 * Reine Hilfen für die Monatsansicht, das Buchungsformular und die Vorlagen
 * (Port der Rechnungen aus MonatsView.swift, KategorieUebersicht.swift und Vorlagen.swift).
 */
import {
  GIROKONTO, istUmbuchung, neueKennung, summe, UMBUCHUNG,
  type Buchung, type BuchungsTyp, type Konto, type Vorlage, type Wertpapier, type Zeitpunkt,
} from '../daten/modelle'
import { euro, type Cent } from './geld'
import { gleicherMonat, tagesAnfang } from './datum'

// MARK: - Kategorien

export interface KategorieSumme {
  kategorie: string
  betrag: Cent
  /** neueste zuerst */
  buchungen: Buchung[]
}

/** Summiert Buchungen pro Kategorie, größte zuerst (wie `kategorieSummen`). */
export function kategorieSummen(buchungen: readonly Buchung[]): KategorieSumme[] {
  const gruppen = new Map<string, Buchung[]>()
  for (const b of buchungen) {
    const liste = gruppen.get(b.kategorie)
    if (liste) liste.push(b)
    else gruppen.set(b.kategorie, [b])
  }
  return [...gruppen.entries()]
    .map(([kategorie, liste]) => ({
      kategorie,
      betrag: liste.reduce((s, b) => s + b.betrag, 0),
      buchungen: [...liste].sort((x, y) => y.datum - x.datum),
    }))
    .sort((x, y) => y.betrag - x.betrag)
}

/** „42 %“ – ganze Prozent wie `.percent.precision(.fractionLength(0))` */
export function prozent(anteil: number): string {
  return new Intl.NumberFormat('de-DE', { style: 'percent', maximumFractionDigits: 0 }).format(anteil)
}

// MARK: - Tage

export interface TagesGruppe {
  tag: Zeitpunkt
  buchungen: Buchung[]
}

/** Buchungen nach Kalendertag gruppiert – neuester Tag oben, im Tag neueste zuerst. */
export function nachTagen(buchungen: readonly Buchung[]): TagesGruppe[] {
  const gruppen = new Map<Zeitpunkt, Buchung[]>()
  for (const b of [...buchungen].sort((x, y) => y.datum - x.datum)) {
    const tag = tagesAnfang(b.datum)
    const liste = gruppen.get(tag)
    if (liste) liste.push(b)
    else gruppen.set(tag, [b])
  }
  return [...gruppen.entries()].map(([tag, liste]) => ({ tag, buchungen: liste })).sort((x, y) => y.tag - x.tag)
}

/** „Heute“, „Gestern“ oder z. B. „Mittwoch, 2. Dezember“ */
export function tagesTitel(datum: Zeitpunkt, jetzt: Zeitpunkt = Date.now()): string {
  const tag = tagesAnfang(datum)
  const heute = tagesAnfang(jetzt)
  if (tag === heute) return 'Heute'
  const gestern = new Date(heute)
  gestern.setDate(gestern.getDate() - 1)
  if (tag === gestern.getTime()) return 'Gestern'
  return new Date(datum).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })
}

/** Saldo eines Tages: Einnahmen − Ausgaben */
export function saldo(liste: readonly Buchung[]): Cent {
  return summe([...liste], 'Einnahme') - summe([...liste], 'Ausgabe')
}

/** „Dezember 2026“ */
export function monatsTitel(monat: Zeitpunkt): string {
  return new Date(monat).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })
}

/** Im aktuellen Monat: jetzt. In anderen Monaten: der 1. des Monats. */
export function standardDatum(monat: Zeitpunkt, jetzt: Zeitpunkt = Date.now()): Zeitpunkt {
  return gleicherMonat(jetzt, monat) ? jetzt : monat
}

/** Neuer Tag aus dem Datumsfeld, Uhrzeit der bisherigen Zeit behalten */
export function tagSetzen(alt: Zeitpunkt, neuerTag: Zeitpunkt): Zeitpunkt {
  const a = new Date(alt), n = new Date(neuerTag)
  return new Date(n.getFullYear(), n.getMonth(), n.getDate(), a.getHours(), a.getMinutes(), a.getSeconds(), a.getMilliseconds()).getTime()
}

// MARK: - Mehrere löschen

export function loeschenTitel(anzahl: number): string {
  return anzahl === 1 ? '1 Buchung löschen?' : `${anzahl} Buchungen löschen?`
}

/** z. B. „3 Ausgaben (45,20 €) und 1 Einnahme (800,00 €) werden gelöscht. …“ */
export function loeschenText(liste: readonly Buchung[]): string {
  const umbuchungen = liste.filter(istUmbuchung)
  const aus = liste.filter((b) => b.typ === 'Ausgabe' && !istUmbuchung(b))
  const ein = liste.filter((b) => b.typ === 'Einnahme')
  const teile: string[] = []
  if (umbuchungen.length > 0) {
    const s = umbuchungen.reduce((x, b) => x + b.betrag, 0)
    teile.push(`${umbuchungen.length} ${umbuchungen.length === 1 ? 'Umbuchung' : 'Umbuchungen'} (${euro(s)})`)
  }
  if (aus.length > 0) teile.push(`${aus.length} ${aus.length === 1 ? 'Ausgabe' : 'Ausgaben'} (${euro(summe(aus, 'Ausgabe'))})`)
  if (ein.length > 0) teile.push(`${ein.length} ${ein.length === 1 ? 'Einnahme' : 'Einnahmen'} (${euro(summe(ein, 'Einnahme'))})`)
  const aufzaehlung = teile.length > 1 ? `${teile.slice(0, -1).join(', ')} und ${teile[teile.length - 1]}` : teile[0]
  return aufzaehlung + ' ' + (liste.length === 1 ? 'wird' : 'werden') + ' gelöscht. Das lässt sich nicht rückgängig machen.'
}

// MARK: - Vorlagen

/** Meistgenutzte zuerst, dann alphabetisch */
export function vorlagenSortiert(liste: readonly Vorlage[]): Vorlage[] {
  return [...liste].sort((a, b) => b.nutzungen - a.nutzungen || a.name.localeCompare(b.name, 'de'))
}

/** Was eine Vorlage über Konten und Wertpapier weiß – geprüft gegen den aktuellen Bestand */
export interface VorlagenKonten {
  /** Konto der Buchung bzw. „Von“ (Girokonto, wenn das gespeicherte fehlt) */
  konto: string
  /** Ziel einer Umbuchung (null = keine Umbuchung oder Zielkonto fehlt) */
  gegenkonto: string | null
  /** nur, wenn es das Wertpapier noch gibt */
  wertpapier: string | null
  /** false = ein gespeichertes Konto gibt es nicht mehr (gelöscht/archiviert) → nicht ungefragt eintragen */
  vollstaendig: boolean
}

export type KontenBestand = { konten: readonly Konto[]; wertpapiere: readonly Wertpapier[] }

export function vorlagenKonten(v: Vorlage, b: KontenBestand): VorlagenKonten {
  const da = (id: string) => id === GIROKONTO || b.konten.some((k) => k.kennung === id && !k.archiviert)
  const konto = v.konto ?? GIROKONTO
  const gegen = v.gegenkonto ?? null
  const kontoDa = da(konto)
  const gegenDa = gegen === null || da(gegen)
  const papier = v.wertpapier && b.wertpapiere.some((w) => w.kennung === v.wertpapier && !w.archiviert) ? v.wertpapier : null
  return {
    konto: kontoDa ? konto : GIROKONTO,
    gegenkonto: gegen !== null && gegenDa ? gegen : null,
    wertpapier: papier,
    vollstaendig: kontoDa && gegenDa,
  }
}

/** Ist die Vorlage eine Umbuchung zwischen eigenen Konten? */
export function istUmbuchungsVorlage(v: Pick<Vorlage, 'gegenkonto'>): boolean {
  return (v.gegenkonto ?? null) !== null
}

/**
 * Fertige Buchung aus einer Vorlage – nur mit hinterlegtem Betrag und nur, wenn ihre Konten noch existieren
 * (sonst null: dann öffnet die Oberfläche das vorausgefüllte Formular).
 */
export function buchungAusVorlage(v: Vorlage, datum: Zeitpunkt, b: KontenBestand = { konten: [], wertpapiere: [] }): Buchung | null {
  if (v.betrag === null) return null
  const k = vorlagenKonten(v, b)
  if (!k.vollstaendig) return null
  const umbuchung = k.gegenkonto !== null
  return {
    kennung: neueKennung(),
    titel: v.titel,
    betrag: v.betrag,
    datum,
    typ: umbuchung ? 'Ausgabe' : v.typ,
    kategorie: umbuchung ? UMBUCHUNG : v.kategorie,
    notiz: v.notiz,
    wiederkehrend: v.wiederkehrend,
    dauerauftragID: null,
    ...(k.konto !== GIROKONTO ? { konto: k.konto } : {}),
    ...(umbuchung ? { gegenkonto: k.gegenkonto } : {}),
    ...(k.wertpapier ? { wertpapier: k.wertpapier } : {}),
  }
}

/** Text im Vorlagen-Menü: „Tanken …“ oder „Miete · 800,00 €“ */
export function vorlagenMenueText(v: Vorlage): string {
  return v.betrag === null ? `${v.name} …` : `${v.name} · ${euro(v.betrag)}`
}

export interface VorlagenEingabe {
  titel: string
  betrag: Cent | null
  typ: BuchungsTyp
  kategorie: string
  notiz: string
  wiederkehrend: boolean
  /** Konto (Girokonto = null) bzw. „Von“ bei Umbuchungen */
  konto?: string | null
  /** Ziel einer Umbuchung */
  gegenkonto?: string | null
  wertpapier?: string | null
  /** Name, wenn die Bezeichnung leer ist (sonst die Kategorie) – z. B. „Girokonto → Tagesgeld“ */
  ersatzName?: string
  /** Kennung der Vorlage, mit der die Buchung ausgefüllt wurde – sie wird aktualisiert (Name bleibt) */
  basis?: string | null
}

/**
 * „Als Vorlage speichern“ im Buchungsformular: Wurde mit einer Vorlage ausgefüllt (`basis`), wird diese aktualisiert.
 * Sonst wird eine gleichnamige Vorlage gleicher Art (Typ bzw. Umbuchung) aktualisiert oder eine neue angelegt.
 * Name = Bezeichnung oder – wenn leer – der Ersatzname bzw. die Kategorie.
 */
export function alsVorlage(vorhandene: readonly Vorlage[], e: VorlagenEingabe, jetzt: Zeitpunkt = Date.now()): Vorlage {
  const titel = e.titel.trim()
  const umbuchung = (e.gegenkonto ?? null) !== null
  const typ: BuchungsTyp = umbuchung ? 'Ausgabe' : e.typ
  const kategorie = umbuchung ? UMBUCHUNG : e.kategorie
  const name = titel !== '' ? titel : e.ersatzName?.trim() || kategorie
  const alt = vorhandene.find((v) => v.kennung === e.basis)
    ?? vorhandene.find((v) => v.name === name && v.typ === typ && istUmbuchungsVorlage(v) === umbuchung)
  const konto = e.konto && e.konto !== GIROKONTO ? e.konto : null
  const felder = {
    titel, betrag: e.betrag, kategorie, notiz: e.notiz, wiederkehrend: e.wiederkehrend,
    konto, gegenkonto: umbuchung ? e.gegenkonto! : null, wertpapier: e.wertpapier ?? null,
  }
  if (alt) return { ...alt, ...felder, typ }
  return { kennung: neueKennung(), name, typ, nutzungen: 0, erstelltAm: jetzt, ...felder }
}
