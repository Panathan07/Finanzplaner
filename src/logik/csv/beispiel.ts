/** CSV-Beispiele, Vorlagen und Spaltenbeschreibung für die Import-Anleitung */
import { type Zeitpunkt } from '../../daten/modelle'
import { monatsAnfang, plusMonate } from '../datum'
import { auftragSpalten, type ImportArt, kategorieSpalten, spalten } from './typen'
import { zwei } from './schreiben'

export function spaltenNamen(art: ImportArt): string[] {
  return art === 'buchungen' ? spalten : art === 'auftraege' ? auftragSpalten : kategorieSpalten
}

export const pflichtSpalten: Record<ImportArt, string[]> = {
  buchungen: ['Monat', 'Tag', 'Betrag'],
  auftraege: ['Betrag', 'Rhythmus', 'Erster Termin'],
  kategorien: ['Typ', 'Name'],
}

/** Spalten, deren Inhalt rechtsbündig stehen soll (Zahlen) */
export const rechtsbuendigeSpalten = ['Tag', 'Betrag', 'Anzahl', 'Position']

/** Beispieldaten (passend zum aktuellen Datum) */
export function beispielZeilen(art: ImportArt, jetzt: Zeitpunkt = Date.now()): string[][] {
  switch (art) {
    case 'buchungen': {
      const monat = (t: Zeitpunkt) => { const d = new Date(t); return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}` }
      const m2 = monat(monatsAnfang(jetzt))
      const m1 = monat(plusMonate(monatsAnfang(jetzt), -1))
      return [
        [m1, '1', 'Einnahme', 'Gehalt', 'Lohn', '2400,00', 'ja', '', '', '', ''],
        [m1, '3', 'Ausgabe', 'Miete', 'Wohnung', '850,00', 'ja', '', '', '', ''],
        [m1, '14', 'Ausgabe', 'Lebensmittel', 'Rewe', '43,20', 'nein', '', '', '', ''],
        [m2, '1', 'Einnahme', 'Gehalt', 'Lohn', '2400,00', 'ja', '', '', '', ''],
        [m2, '2', 'Ausgabe', 'Freizeit', 'Kino', '12,50', 'nein', 'mit Anna', '', '', ''],
      ]
    }
    case 'auftraege': {
      const j = new Date(jetzt).getFullYear()
      return [
        ['Einnahme', 'Gehalt', 'Lohn', '2400,00', 'Monatlich', `01.01.${j}`, 'Nie', '', '', 'nein', '', '', ''],
        ['Ausgabe', 'Miete', 'Wohnung', '850,00', 'Monatlich', `03.01.${j}`, 'Nie', '', '', 'nein', '', '', ''],
        ['Ausgabe', 'Abos', 'Netflix', '13,99', 'Monatlich', `15.03.${j}`, 'Am Datum', `15.02.${j + 1}`, '', 'nein', '', '', ''],
        ['Ausgabe', 'Versicherung', 'Haftpflicht', '64,00', 'Jährlich', `01.02.${j}`, 'Nie', '', '', 'nein', '', '', ''],
        ['Ausgabe', 'Freizeit', 'Fitnessstudio', '29,90', 'Alle 2 Wochen', `05.01.${j}`, 'Nach Anzahl', '', '26', 'nein', '', 'Probe-Abo', ''],
      ]
    }
    case 'kategorien':
      return [
        ['Ausgabe', 'Miete', 'house', '#007AFF', '1'],
        ['Ausgabe', 'Lebensmittel', 'shopping-cart', '#34C759', '2'],
        ['Ausgabe', 'Restaurant', 'utensils', '#FF9500', '3'],
        ['Ausgabe', 'Sonstiges', 'circle-ellipsis', '#8E8E93', '4'],
        ['Einnahme', 'Gehalt', 'banknote', '#34C759', '1'],
        ['Einnahme', 'Sonstiges', 'circle-ellipsis', '#8E8E93', '2'],
      ]
  }
}

/** Das Beispiel als roher CSV-Text (Semikolon, „\n“ – zum Anzeigen) */
export function beispielCSV(art: ImportArt, jetzt: Zeitpunkt = Date.now()): string {
  return [spaltenNamen(art), ...beispielZeilen(art, jetzt)].map((z) => z.join(';')).join('\n')
}

/** Inhalt der Vorlage-Datei (BOM + CRLF wie der Export) */
export function vorlageInhalt(art: ImportArt, jetzt: Zeitpunkt = Date.now()): string {
  return '﻿' + beispielCSV(art, jetzt).replace(/\n/g, '\r\n') + '\r\n'
}

export function vorlageName(art: ImportArt): string {
  return art === 'buchungen' ? 'Finanzplaner_Vorlage.csv'
    : art === 'auftraege' ? 'Dauerauftraege_Vorlage.csv' : 'Kategorien_Vorlage.csv'
}

export interface SpaltenInfo { name: string; pflicht: boolean; text: string }

export function spaltenInfos(art: ImportArt): SpaltenInfo[] {
  const typ: SpaltenInfo = { name: 'Typ', pflicht: false,
    text: '„Einnahme“ oder „Ausgabe“. Fehlt der Typ, gilt: negativer Betrag = Ausgabe, positiver = Einnahme.' }
  const kategorie: SpaltenInfo = { name: 'Kategorie', pflicht: false,
    text: 'Eine der Kategorien unten. Unbekannte Kategorien werden zu „Sonstiges“, der Name landet in der Notiz.' }
  const betrag: SpaltenInfo = { name: 'Betrag', pflicht: true,
    text: 'Zahl mit Komma, z. B. 12,50 oder 1.234,56. Ohne Minus, wenn ein Typ angegeben ist. „€“ ist erlaubt.' }
  const notiz: SpaltenInfo = { name: 'Notiz', pflicht: false, text: 'Freier Text.' }

  switch (art) {
    case 'buchungen':
      return [
        { name: 'Monat', pflicht: true, text: 'Jahr und Monat, z. B. 2026-12. Erkannt werden auch 12.2026, 12/2026 oder Dez 26.' },
        { name: 'Tag', pflicht: true, text: 'Tag im Monat als Zahl, 1 bis 31. Der Tag muss zum Monat passen (kein 31. November).' },
        typ, kategorie,
        { name: 'Bezeichnung', pflicht: false, text: 'Freier Text, z. B. „Rewe“ oder „Miete Dezember“.' },
        betrag,
        { name: 'Wiederkehrend', pflicht: false,
          text: '„ja“ oder „nein“ – nur zur Info. Neue Termine entstehen ausschließlich über Daueraufträge.' },
        notiz,
        { name: 'Dauerauftrag-ID', pflicht: false,
          text: 'Verknüpft die Buchung mit ihrem Dauerauftrag. Wird beim Export ausgefüllt – bei eigenen Zeilen leer lassen.' },
        { name: 'Konto', pflicht: false,
          text: 'Name des Kontos aus dem Tab „Vermögen“, z. B. „Bargeld“. Leer = Girokonto.' },
        { name: 'Gegenkonto', pflicht: false,
          text: 'Nur bei Umbuchungen zwischen eigenen Konten: wohin das Geld geht, z. B. „Tagesgeld“. Das Konto muss in der App angelegt sein.' },
      ]
    case 'auftraege':
      return [
        typ, kategorie,
        { name: 'Bezeichnung', pflicht: false, text: 'Freier Text, z. B. „Miete“ oder „Netflix“.' },
        betrag,
        { name: 'Rhythmus', pflicht: true,
          text: 'Täglich, Wöchentlich, Alle 2 Wochen, Monatlich, Vierteljährlich, Halbjährlich, Jährlich – oder frei wie „Alle 10 Tage“ bzw. „Alle 3 Monate“. Auch „14-tägig“ und „quartalsweise“ werden erkannt.' },
        { name: 'Erster Termin', pflicht: true,
          text: 'Datum des ersten Termins, z. B. 01.01.2026. Alle weiteren Termine werden davon ausgehend berechnet.' },
        { name: 'Endet', pflicht: false,
          text: '„Nie“, „Am Datum“ oder „Nach Anzahl“. Leer: ergibt sich automatisch aus Enddatum bzw. Anzahl.' },
        { name: 'Enddatum', pflicht: false, text: 'Letztes mögliches Datum – nur bei „Am Datum“.' },
        { name: 'Anzahl', pflicht: false, text: 'Anzahl der Termine insgesamt – nur bei „Nach Anzahl“.' },
        { name: 'Pausiert', pflicht: false, text: '„ja“ oder „nein“. Leer bedeutet „nein“.' },
        { name: 'Eingetragen bis', pflicht: false,
          text: 'Datum des zuletzt eingetragenen Termins. Leer lassen: Termine vor heute werden nicht nachgetragen, ab heute geht es automatisch weiter.' },
        notiz,
        { name: 'ID', pflicht: false,
          text: 'Wird von der App vergeben und verbindet Daueraufträge mit ihren Buchungen. Bei neuen Zeilen leer lassen.' },
      ]
    case 'kategorien':
      return [
        { name: 'Typ', pflicht: true, text: '„Ausgabe“ oder „Einnahme“ – jede Kategorie gehört zu genau einer der beiden Listen.' },
        { name: 'Name', pflicht: true,
          text: 'Name der Kategorie. Muss genauso geschrieben sein wie in den Buchungen (Groß-/Kleinschreibung egal).' },
        { name: 'Symbol', pflicht: false,
          text: 'Name eines Symbols, z. B. „house“ oder „shopping-cart“. Leer: Die App vergibt ein Symbol.' },
        { name: 'Farbe', pflicht: false,
          text: 'Hex-Farbcode, z. B. #007AFF (blau) oder #FF9500 (orange). Leer: Die App vergibt eine Farbe.' },
        { name: 'Position', pflicht: false,
          text: 'Reihenfolge innerhalb der Liste (1 = ganz oben). Leer: Reihenfolge der Zeilen in der Datei.' },
      ]
  }
}
