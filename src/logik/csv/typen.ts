/** CSV: Typen, Fehler und Spaltennamen */
import { type Buchung, type Dauerauftrag, type Kategorie, type Konto, type Zeitpunkt } from '../../daten/modelle'

export type ImportArt = 'buchungen' | 'auftraege' | 'kategorien'

export type ImportFehlerArt = 'leer' | 'spaltenFehlen' | 'auftragSpaltenFehlen' | 'kategorieSpaltenFehlen'

const fehlerTexte: Record<ImportFehlerArt, string> = {
  leer: 'Die Datei enthält keine Daten.',
  spaltenFehlen:
    'Benötigte Spalten nicht gefunden: „Monat“ und „Tag“ (oder „Datum“) sowie „Betrag“. Die erste Zeile muss die Spaltennamen enthalten – am besten eine exportierte Datei als Vorlage nehmen.',
  kategorieSpaltenFehlen:
    'Das sieht nicht nach einer Kategorie-Tabelle aus: Benötigt werden die Spalten „Typ“ und „Name“.',
  auftragSpaltenFehlen:
    'Das sieht nicht nach einer Dauerauftrags-Tabelle aus: Benötigt werden die Spalten „Betrag“, „Rhythmus“ und „Erster Termin“. Tipp: Buchungen bitte über „Buchungen importieren“ einlesen.',
}

/** Wie Swifts `ImportFehler` – `message` ist der deutsche Text für die Meldung */
export class ImportFehler extends Error {
  readonly art: ImportFehlerArt
  constructor(art: ImportFehlerArt) {
    super(fehlerTexte[art])
    this.name = 'ImportFehler'
    this.art = art
  }
}

/** Inhalt einer (Gesamt-)Datei – jede Tabelle ist optional */
export interface GesamtErgebnis {
  buchungen: Buchung[]
  kategorien: Kategorie[]
  auftraege: Dauerauftrag[]
  /** Zeilennummern (wie in Excel), die nicht gelesen werden konnten – sortiert */
  fehlerhafteZeilen: number[]
  unbekannteTabellen: number
  istLeer: boolean
}

export interface LeseOptionen {
  /**
   * Bekannte Kategorien (für die Zuordnung: unbekannte → „Sonstiges“, Name in die Notiz).
   * Standard: die Standard-Kategorien der App. Kategorien aus einer Kategorie-Tabelle
   * in derselben Datei zählen zusätzlich als bekannt.
   */
  kategorien?: Pick<Kategorie, 'name' | 'typ'>[]
  /** „Heute“ (für „Eingetragen bis“ ohne Angabe, zweistellige Jahre, Erstellungszeit) */
  jetzt?: Zeitpunkt
  /** Vorhandene Konten – Spalten „Konto“/„Gegenkonto“ enthalten deren Namen */
  konten?: Pick<Konto, 'kennung' | 'name'>[]
}

// MARK: - Spalten

export const spalten = ['Monat', 'Tag', 'Typ', 'Kategorie', 'Bezeichnung', 'Betrag', 'Wiederkehrend', 'Notiz', 'Dauerauftrag-ID', 'Konto', 'Gegenkonto']
export const auftragSpalten = ['Typ', 'Kategorie', 'Bezeichnung', 'Betrag', 'Rhythmus', 'Erster Termin',
  'Endet', 'Enddatum', 'Anzahl', 'Pausiert', 'Eingetragen bis', 'Notiz', 'ID']
export const kategorieSpalten = ['Typ', 'Name', 'Symbol', 'Farbe', 'Position']
