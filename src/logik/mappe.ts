/**
 * Inhalt der formatierten Tabellen-Datei (Excel / LibreOffice):
 * ein Blatt je Jahr (Übersicht + 12 Monatstabellen nebeneinander) · Kategorien · Daueraufträge – zum Lesen und Auswerten, nicht zum Zurückspielen.
 */
import { anzeigeTitel, type Buchung, type BuchungsTyp, type Dauerauftrag, type Kategorie, type Zeitpunkt } from '../daten/modelle'
import { istBeendet, naechsterTermin, rhythmusText, termin } from './planer'
import { ODS_TYP, XLSX_TYP, odsDatei, xlsxDatei, type Blatt, type Zelle } from './tabelle'

export interface MappeDaten {
  buchungen: Buchung[]
  auftraege: Dauerauftrag[]
  kategorien: Kategorie[]
}

const kopf = (wert: string, rechts = false): Zelle => ({ wert, art: 'kopf', rechts })
const text = (wert: string, extra: Partial<Zelle> = {}): Zelle => ({ wert, ...extra })
const euro = (cent: number, extra: Partial<Zelle> = {}): Zelle => ({ wert: cent / 100, format: 'euro', ...extra })
const datum = (t: Zeitpunkt): Zelle => ({ wert: t, format: 'datum' })

/** grün bei Plus, rot bei Minus */
const vorzeichenFarbe = (cent: number) => (cent < 0 ? 'rot' : cent > 0 ? 'gruen' : undefined)
const typFarbe = (typ: BuchungsTyp) => (typ === 'Einnahme' ? 'gruen' : 'rot')
const mitVorzeichen = (b: { typ: BuchungsTyp; betrag: number }) => (b.typ === 'Einnahme' ? b.betrag : -b.betrag)

const monatsName = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' })

function breite(texte: string[], min: number, max: number): number {
  return Math.min(max, Math.max(min, ...texte.map((t) => t.length)))
}

// MARK: - Blätter

/** Ein Tabellenblock: 4 Spalten breit; oben Titel, Einnahmen, Ausgaben, Saldo, Spaltenköpfe */
interface Block { breiten: number[]; zeilen: (Zelle | null)[][] }
const BLOCK_KOPF = 5

function summenKopf(titel: string, ein: number, aus: number, spalten: [string, string, string, string]): (Zelle | null)[][] {
  const saldo = ein - aus
  return [
    [{ wert: titel, art: 'kopf', spalten: 4 }, null, null, null],
    [text('Einnahmen', { spalten: 3 }), null, null, euro(ein, { farbe: ein ? 'gruen' : undefined })],
    [text('Ausgaben', { spalten: 3 }), null, null, euro(aus, { farbe: aus ? 'rot' : undefined })],
    [text('Saldo', { art: 'summe', spalten: 3 }), null, null, euro(saldo, { art: 'summe', farbe: vorzeichenFarbe(saldo) })],
    spalten.map((t, i) => text(t, { art: 'abschnitt', rechts: i === 3 || (spalten[0] === 'Monat' && i > 0) })),
  ]
}

function summenVon(liste: Buchung[]): Summen {
  const s = leer()
  for (const b of liste) dazu(s, b)
  return s
}

function monatsBlock(jahr: number, monat: number, buchungen: Buchung[]): Block {
  const liste = buchungen
    .filter((b) => new Date(b.datum).getMonth() === monat)
    .sort((a, b) => a.datum - b.datum || anzeigeTitel(a).localeCompare(anzeigeTitel(b), 'de'))
  const s = summenVon(liste)
  const zeilen = summenKopf(monatsName.format(new Date(jahr, monat, 1)), s.ein, s.aus, ['Datum', 'Bezeichnung', 'Kategorie', 'Betrag'])
  for (const b of liste) {
    const betrag = mitVorzeichen(b)
    zeilen.push([
      { wert: b.datum, format: 'tag' },
      text(anzeigeTitel(b)),
      text(b.kategorie, { farbe: 'grau' }),
      euro(betrag, { farbe: vorzeichenFarbe(betrag) }),
    ])
  }
  if (liste.length === 0) zeilen.push([text('keine Buchungen', { farbe: 'grau', spalten: 4 }), null, null, null])
  return {
    breiten: [7, breite(liste.map(anzeigeTitel), 12, 26), breite(liste.map((b) => b.kategorie), 10, 18), 11],
    zeilen,
  }
}

function jahresUebersicht(jahr: number, buchungen: Buchung[]): Block {
  const s = summenVon(buchungen)
  const zeilen = summenKopf(`Jahr ${jahr}`, s.ein, s.aus, ['Monat', 'Einnahmen', 'Ausgaben', 'Saldo'])
  for (let m = 0; m < 12; m++) {
    const ms = summenVon(buchungen.filter((b) => new Date(b.datum).getMonth() === m))
    const saldo = ms.ein - ms.aus
    const leerMonat = ms.n === 0
    zeilen.push([
      text(monatsName.format(new Date(jahr, m, 1)), { farbe: leerMonat ? 'grau' : undefined }),
      euro(ms.ein, { farbe: leerMonat ? 'grau' : undefined }),
      euro(ms.aus, { farbe: leerMonat ? 'grau' : undefined }),
      euro(saldo, { farbe: leerMonat ? 'grau' : vorzeichenFarbe(saldo) }),
    ])
  }
  return { breiten: [15, 12, 12, 12], zeilen }
}

/** so viel Spaltenbreite passt auf eine Querformat-Seite (Zeichen + Rand je Spalte) */
const SEITE = 120

/** Blöcke nebeneinander, getrennt durch eine schmale leere Spalte; beim Drucken bleibt jeder Block auf einer Seite */
function nebeneinander(bloecke: Block[]): { breiten: number[]; zeilen: (Zelle | null)[][]; seitenUmbrueche: number[] } {
  const breiten: number[] = []
  const seitenUmbrueche: number[] = []
  let seite = 0
  const hoehe = Math.max(...bloecke.map((b) => b.zeilen.length))
  const zeilen: (Zelle | null)[][] = Array.from({ length: hoehe }, () => [])
  bloecke.forEach((block, i) => {
    if (i > 0) {
      breiten.push(1)
      for (const z of zeilen) z.push(null)
      seite += 3
    }
    const blockBreite = block.breiten.reduce((s, w) => s + w + 2, 0)
    if (i > 0 && seite + blockBreite > SEITE) {
      seitenUmbrueche.push(breiten.length)
      seite = 0
    }
    seite += blockBreite
    breiten.push(...block.breiten)
    for (let r = 0; r < hoehe; r++) {
      const zeile = block.zeilen[r] ?? []
      for (let c = 0; c < block.breiten.length; c++) zeilen[r].push(zeile[c] ?? null)
    }
  })
  return { breiten, zeilen, seitenUmbrueche }
}

function jahresBlatt(jahr: number, buchungen: Buchung[]): Blatt {
  const imJahr = buchungen.filter((b) => new Date(b.datum).getFullYear() === jahr)
  const bloecke = [jahresUebersicht(jahr, imJahr)]
  for (let m = 0; m < 12; m++) bloecke.push(monatsBlock(jahr, m, imJahr))
  return { name: String(jahr), ...nebeneinander(bloecke), fixiert: BLOCK_KOPF, einpassen: false }
}

interface Summen { ein: number; aus: number; n: number }
const leer = (): Summen => ({ ein: 0, aus: 0, n: 0 })
function dazu(s: Summen, b: Buchung) {
  if (b.typ === 'Einnahme') s.ein += b.betrag; else s.aus += b.betrag
  s.n++
}

function kategorieBlatt(buchungen: Buchung[], kategorien: Kategorie[]): Blatt {
  const jahre = [...new Set(buchungen.map((b) => new Date(b.datum).getFullYear()))].sort((a, b) => a - b)
  const spalten = jahre.length + 3   // Kategorie, Jahre …, Gesamt, Anteil
  const zeilen: (Zelle | null)[][] = [[
    kopf('Kategorie'), ...jahre.map((j) => kopf(String(j), true)), kopf('Gesamt', true), kopf('Anteil', true),
  ]]

  for (const typ of ['Einnahme', 'Ausgabe'] as BuchungsTyp[]) {
    const vomTyp = buchungen.filter((b) => b.typ === typ)
    if (vomTyp.length === 0) continue
    // Reihenfolge wie in der App, unbekannte Kategorien hinten an
    const reihenfolge = kategorien.filter((k) => k.typ === typ).map((k) => k.name)
    for (const b of vomTyp) if (!reihenfolge.includes(b.kategorie)) reihenfolge.push(b.kategorie)

    const summe = (liste: Buchung[]) => liste.reduce((s, b) => s + b.betrag, 0)
    const gesamt = summe(vomTyp)
    const jahrSumme = (liste: Buchung[], j: number) => summe(liste.filter((b) => new Date(b.datum).getFullYear() === j))

    const abschnitt: Zelle[] = [text(typ === 'Einnahme' ? 'Einnahmen' : 'Ausgaben', { art: 'abschnitt', farbe: typFarbe(typ) })]
    for (let i = 1; i < spalten; i++) abschnitt.push(text('', { art: 'abschnitt' }))
    zeilen.push(abschnitt)

    for (const name of reihenfolge) {
      const liste = vomTyp.filter((b) => b.kategorie === name)
      if (liste.length === 0) continue
      const s = summe(liste)
      zeilen.push([text(name), ...jahre.map((j) => euro(jahrSumme(liste, j))), euro(s, { fett: true }), { wert: gesamt ? s / gesamt : 0, format: 'prozent' }])
    }
    zeilen.push([
      text(`Summe ${typ === 'Einnahme' ? 'Einnahmen' : 'Ausgaben'}`, { art: 'summe' }),
      ...jahre.map((j) => euro(jahrSumme(vomTyp, j), { art: 'summe' })),
      euro(gesamt, { art: 'summe', farbe: typFarbe(typ) }),
      { wert: 1, format: 'prozent', art: 'summe' },
    ])
    zeilen.push([])
  }
  zeilen.pop()
  const namen = buchungen.map((b) => b.kategorie)
  return { name: 'Kategorien', breiten: [breite(namen, 16, 30), ...jahre.map(() => 13), 14, 9], zeilen, fixiert: 1 }
}

function auftragsBlatt(auftraege: Dauerauftrag[]): Blatt {
  const sortiert = [...auftraege].sort((a, b) =>
    a.typ.localeCompare(b.typ) || anzeigeTitel(a).localeCompare(anzeigeTitel(b), 'de'))
  const zeilen: Zelle[][] = [[
    kopf('Bezeichnung'), kopf('Typ'), kopf('Kategorie'), kopf('Betrag', true), kopf('Rhythmus'),
    kopf('Erster Termin'), kopf('Nächster Termin'), kopf('Ende'), kopf('Status'), kopf('Notiz'),
  ]]
  for (const a of sortiert) {
    const naechster = a.pausiert ? null : naechsterTermin(a)
    const ende: Zelle = a.endeArt === 'nie'
      ? text('ohne Ende')
      : a.endeArt === 'datum' ? datum(a.ende) : { ...datum(termin(a, a.anzahl - 1)) }
    const status = a.pausiert ? 'pausiert' : istBeendet(a) ? 'beendet' : 'aktiv'
    zeilen.push([
      text(anzeigeTitel(a)),
      text(a.typ),
      text(a.kategorie),
      euro(mitVorzeichen(a), { farbe: typFarbe(a.typ) }),
      text(rhythmusText(a)),
      datum(a.start),
      naechster === null ? text('–', { farbe: 'grau', rechts: true }) : datum(naechster),
      ende,
      text(status, { farbe: status === 'aktiv' ? undefined : 'grau' }),
      text(a.notiz, { farbe: 'grau' }),
    ])
  }
  return {
    name: 'Daueraufträge',
    breiten: [breite(sortiert.map(anzeigeTitel), 16, 36), 9, breite(sortiert.map((a) => a.kategorie), 12, 28), 13,
      breite(sortiert.map(rhythmusText), 10, 24), 13, 15, 11, 9, breite(sortiert.map((a) => a.notiz), 10, 50)],
    zeilen,
    fixiert: 1,
    filter: true,
  }
}

export function mappe(d: MappeDaten): Blatt[] {
  const jahre = [...new Set(d.buchungen.map((b) => new Date(b.datum).getFullYear()))].sort((a, b) => a - b)
  const blaetter = [...jahre.map((j) => jahresBlatt(j, d.buchungen)), kategorieBlatt(d.buchungen, d.kategorien)]
  if (d.auftraege.length > 0) blaetter.push(auftragsBlatt(d.auftraege))
  return blaetter
}

// MARK: - Datei

export type TabellenFormat = 'xlsx' | 'ods'

export function tabellenDatei(d: MappeDaten, format: TabellenFormat, jetzt = new Date()): { daten: Uint8Array<ArrayBuffer>; name: string; typ: string } {
  const blaetter = mappe(d)
  const tag = `${jetzt.getFullYear()}-${String(jetzt.getMonth() + 1).padStart(2, '0')}-${String(jetzt.getDate()).padStart(2, '0')}`
  return format === 'xlsx'
    ? { daten: xlsxDatei(blaetter, jetzt), name: `Finanzplaner_${tag}.xlsx`, typ: XLSX_TYP }
    : { daten: odsDatei(blaetter, jetzt), name: `Finanzplaner_${tag}.ods`, typ: ODS_TYP }
}
