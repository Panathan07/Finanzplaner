/**
 * Export und Import als CSV (öffnet sich in Excel und LibreOffice Calc).
 * Port von DatenAustausch.swift (+ Beispiel aus ImportBeispielView.swift,
 * Übernahme-Logik aus DatenView.swift / KategorienSpeicher.importieren).
 *
 * Alles hier ist rein (keine Seiteneffekte) – Beträge in Cent, Zeitpunkte in Ortszeit (ms).
 *
 * Aufgeteilt in csv/: typen, schreiben, lesen, tabellen, uebernehmen, beispiel – hier nur der Sammel-Export.
 */
export {
  type ImportArt, type ImportFehlerArt, ImportFehler, type GesamtErgebnis, type LeseOptionen, spalten,
  auftragSpalten, kategorieSpalten,
} from './csv/typen'
export { csvText, dateiName } from './csv/schreiben'
export {
  textAusBytes, tabelleAusText, datumLesen, betragLesen, rhythmusLesen, farbpalette, farbeLesen,
} from './csv/lesen'
export { tabellenArt, gesamtLesen } from './csv/tabellen'
export {
  type Bestand, type UebernahmeErgebnis, schluessel, auftragSchluessel, fehlerText, uebernehmen,
} from './csv/uebernehmen'
export {
  spaltenNamen, pflichtSpalten, rechtsbuendigeSpalten, beispielZeilen, beispielCSV, vorlageInhalt, vorlageName,
  type SpaltenInfo, spaltenInfos,
} from './csv/beispiel'
