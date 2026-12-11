/**
 * Inhalt der formatierten Tabellen-Datei (Excel / LibreOffice):
 * Buchungen · Monate · Kategorien · Daueraufträge – zum Lesen und Auswerten, nicht zum Zurückspielen.
 */
import { anzeigeTitel, istWiederkehrend, type Buchung, type BuchungsTyp, type Dauerauftrag, type Kategorie, type Zeitpunkt } from '../daten/modelle'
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
const anzahl = (n: number, extra: Partial<Zelle> = {}): Zelle => ({ wert: n, format: 'zahl', ...extra })

/** grün bei Plus, rot bei Minus */
const vorzeichenFarbe = (cent: number) => (cent < 0 ? 'rot' : cent > 0 ? 'gruen' : undefined)
const typFarbe = (typ: BuchungsTyp) => (typ === 'Einnahme' ? 'gruen' : 'rot')
const mitVorzeichen = (b: { typ: BuchungsTyp; betrag: number }) => (b.typ === 'Einnahme' ? b.betrag : -b.betrag)

const monatsName = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' })

function breite(texte: string[], min: number, max: number): number {
  return Math.min(max, Math.max(min, ...texte.map((t) => t.length)))
}

// MARK: - Blätter

function buchungsBlatt(buchungen: Buchung[]): Blatt {
  const sortiert = [...buchungen].sort((a, b) => a.datum - b.datum || a.titel.localeCompare(b.titel, 'de'))
  const zeilen: Zelle[][] = [[
    kopf('Datum'), kopf('Typ'), kopf('Kategorie'), kopf('Bezeichnung'), kopf('Betrag', true), kopf('Wiederkehrend'), kopf('Notiz'),
  ]]
  for (const b of sortiert) {
    const betrag = mitVorzeichen(b)
    zeilen.push([
      datum(b.datum),
      text(b.typ),
      text(b.kategorie),
      text(b.titel),
      euro(betrag, { farbe: vorzeichenFarbe(betrag) }),
      text(istWiederkehrend(b) ? 'ja' : ''),
      text(b.notiz, { farbe: 'grau' }),
    ])
  }
  return {
    name: 'Buchungen',
    breiten: [11, 9, breite(sortiert.map((b) => b.kategorie), 12, 28), breite(sortiert.map((b) => b.titel), 16, 40), 13, 13, breite(sortiert.map((b) => b.notiz), 12, 50)],
    zeilen,
    fixiert: 1,
    filter: true,
  }
}

interface Summen { ein: number; aus: number; n: number }
const leer = (): Summen => ({ ein: 0, aus: 0, n: 0 })
function dazu(s: Summen, b: Buchung) {
  if (b.typ === 'Einnahme') s.ein += b.betrag; else s.aus += b.betrag
  s.n++
}

function summenZeile(titel: string, s: Summen, art: 'normal' | 'summe'): Zelle[] {
  const saldo = s.ein - s.aus
  return [
    text(titel, { art }),
    euro(s.ein, { art }),
    euro(s.aus, { art }),
    euro(saldo, { art, farbe: vorzeichenFarbe(saldo) }),
    anzahl(s.n, { art }),
  ]
}

function monatsBlatt(buchungen: Buchung[]): Blatt {
  const proMonat = new Map<string, { jahr: number; monat: number; s: Summen }>()
  for (const b of buchungen) {
    const d = new Date(b.datum)
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    if (!proMonat.has(k)) proMonat.set(k, { jahr: d.getFullYear(), monat: d.getMonth(), s: leer() })
    dazu(proMonat.get(k)!.s, b)
  }
  const monate = [...proMonat.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, m]) => m)
  const jahre = [...new Set(monate.map((m) => m.jahr))]

  const zeilen: (Zelle | null)[][] = [[kopf('Monat'), kopf('Einnahmen', true), kopf('Ausgaben', true), kopf('Saldo', true), kopf('Buchungen', true)]]
  const gesamt = leer()
  for (const jahr of jahre) {
    const summe = leer()
    for (const m of monate.filter((x) => x.jahr === jahr)) {
      zeilen.push(summenZeile(monatsName.format(new Date(m.jahr, m.monat, 1)), m.s, 'normal'))
      summe.ein += m.s.ein; summe.aus += m.s.aus; summe.n += m.s.n
    }
    zeilen.push(summenZeile(`Summe ${jahr}`, summe, 'summe'))
    zeilen.push([])
    gesamt.ein += summe.ein; gesamt.aus += summe.aus; gesamt.n += summe.n
  }
  if (jahre.length > 1) zeilen.push(summenZeile('Gesamt', gesamt, 'summe'))
  else zeilen.pop()   // Leerzeile am Ende weg
  return { name: 'Monate', breiten: [16, 14, 14, 14, 11], zeilen, fixiert: 1 }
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
  const blaetter = [buchungsBlatt(d.buchungen), monatsBlatt(d.buchungen), kategorieBlatt(d.buchungen, d.kategorien)]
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
