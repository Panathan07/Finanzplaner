/**
 * Bankumsätze → Vorschau für den Import: bereinigte Buchung, automatische Kategorie (nur Kategorien
 * der App, typische Bank-Kategorien werden vorab angelegt), doppelte Buchungen und Buchungen aus
 * Daueraufträgen erkennen.
 */
export {
  type Sicherheit, type Status, type AuftragsBezug, type NeuerAuftrag, type Posten, type KontoKontext,
  type BankVorschau, BANK_STANDARD, bankStandardErgaenzen,
} from './zuordnen/typen'
export { kategorieFuer } from './zuordnen/kategorie'
export { namenGelernt, titelSetzen, umbuchungsZiele, umbuchungSetzen } from './zuordnen/umbuchung'
export { bankVorschau } from './zuordnen/vorschau'
export {
  passendeAuftraege, auftragZuordnen, istAboKategorie, aboMoeglich, rhythmusSchaetzen, gleicheArt,
  neuenAuftragSetzen,
} from './zuordnen/auftrag'
export { type BankErgebnis, bankUebernehmen } from './zuordnen/uebernehmen'
export { type Auszug, auszuege, startWahl, umbuchungGegen } from './zuordnen/konten'
export { wertpapierAuswahl, wertpapierSetzen } from './zuordnen/depot'
