/**
 * Reine Hilfen für die Monatsansicht, das Buchungsformular und die Vorlagen
 * (Port der Rechnungen aus MonatsView.swift, KategorieUebersicht.swift und Vorlagen.swift).
 */
import { istUmbuchung, neueKennung, summe, type Buchung, type BuchungsTyp, type Vorlage, type Zeitpunkt } from '../../daten/modelle'
import { euro, type Cent } from '../../logik/geld'
import { gleicherMonat, tagesAnfang } from '../../logik/datum'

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

/** Fertige Buchung aus einer Vorlage – nur mit hinterlegtem Betrag */
export function buchungAusVorlage(v: Vorlage, datum: Zeitpunkt): Buchung | null {
  if (v.betrag === null) return null
  return {
    kennung: neueKennung(),
    titel: v.titel,
    betrag: v.betrag,
    datum,
    typ: v.typ,
    kategorie: v.kategorie,
    notiz: v.notiz,
    wiederkehrend: v.wiederkehrend,
    dauerauftragID: null,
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
}

/**
 * „Als Vorlage speichern“ im Buchungsformular: gleichnamige Vorlage (gleicher Typ) wird aktualisiert,
 * sonst eine neue angelegt. Name = Bezeichnung oder – wenn leer – die Kategorie.
 */
export function alsVorlage(vorhandene: readonly Vorlage[], e: VorlagenEingabe, jetzt: Zeitpunkt = Date.now()): Vorlage {
  const titel = e.titel.trim()
  const name = titel === '' ? e.kategorie : titel
  const alt = vorhandene.find((v) => v.name === name && v.typ === e.typ)
  const felder = { titel, betrag: e.betrag, kategorie: e.kategorie, notiz: e.notiz, wiederkehrend: e.wiederkehrend }
  if (alt) return { ...alt, ...felder }
  return { kennung: neueKennung(), name, typ: e.typ, nutzungen: 0, erstelltAm: jetzt, ...felder }
}
