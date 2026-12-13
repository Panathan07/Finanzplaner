/**
 * Datenmodell der Web-App – entspricht den SwiftData-Modellen der bisherigen App
 * (Buchung.swift, Dauerauftrag.swift, Vorlagen.swift, KategorienSpeicher.swift).
 *
 * Grundsätze:
 * - Beträge in ganzen Cent (`Cent`), nie als Gleitkommazahl.
 * - Zeitpunkte als Millisekunden seit 1970 (`Zeitpunkt`, wie `Date.getTime()`), Ortszeit des Geräts.
 * - Jede Sache hat eine `kennung` (UUID in Großbuchstaben wie in Swift) – für den Abgleich.
 */
import type { Cent } from '../logik/geld'

export type Zeitpunkt = number

export type BuchungsTyp = 'Einnahme' | 'Ausgabe'
export const buchungsTypen: BuchungsTyp[] = ['Einnahme', 'Ausgabe']

export type Einheit = 'tage' | 'wochen' | 'monate' | 'jahre'
export type EndeArt = 'nie' | 'datum' | 'anzahl'

/** Eine einzelne Einnahme oder Ausgabe */
export interface Buchung {
  kennung: string
  titel: string
  betrag: Cent
  datum: Zeitpunkt
  typ: BuchungsTyp
  kategorie: string
  notiz: string
  /** Alte Markierung „monatlich wiederkehrend“ (nur noch Anzeige) */
  wiederkehrend: boolean
  /** Gehört zu diesem Dauerauftrag (null = einzelne Buchung) */
  dauerauftragID: string | null
  /** Konto, auf dem die Buchung passiert (fehlt/null = Girokonto). Bei Umbuchungen: das Konto, von dem das Geld kommt. */
  konto?: string | null
  /** Gesetzt = Umbuchung zwischen eigenen Konten: Geld geht von `konto` nach `gegenkonto` (Typ dann immer „Ausgabe“) */
  gegenkonto?: string | null
  /**
   * Bank-Import: automatisch erkannte Bezeichnung (ohne Nummern). Weicht `titel` davon ab, hast du umbenannt –
   * der nächste Import übernimmt deine Bezeichnung für dieselbe Gegenseite.
   */
  bankName?: string | null
  /** Depot: Wertpapier eines Kaufs/Verkaufs (Umbuchung Giro ↔ Depot) oder einer Dividende */
  wertpapier?: string | null
  /** gekaufte bzw. verkaufte Stück in Millionstel (Bruchstücke aus Sparplänen), wenn bekannt */
  stueck?: number | null
  /** Stückzahl nur geschätzt (Sparplan: Rate ÷ letzter Kurs) */
  stueckGeschaetzt?: boolean
  /** Verkauf: Gewinn (+) bzw. Verlust (−) laut Abrechnung */
  gewinn?: Cent | null
}

/** Wiederkehrende Einnahme oder Ausgabe (Gehalt, Miete, Abo …) */
export interface Dauerauftrag {
  kennung: string
  titel: string
  betrag: Cent
  typ: BuchungsTyp
  kategorie: string
  notiz: string
  /** Erster Termin (Tagesanfang) */
  start: Zeitpunkt
  intervall: number
  einheit: Einheit
  endeArt: EndeArt
  ende: Zeitpunkt
  anzahl: number
  pausiert: boolean
  /** Datum des zuletzt eingetragenen Termins – alles danach ist noch offen */
  gebuchtBis: Zeitpunkt | null
  erstelltAm: Zeitpunkt
  /** wie bei der Buchung: Konto (fehlt/null = Girokonto) und – bei Umbuchungen, z. B. Sparrate – das Zielkonto */
  konto?: string | null
  gegenkonto?: string | null
  /** Sparplan: Wertpapier, in das die Rate geht */
  wertpapier?: string | null
}

// MARK: - Konten

/** giro/tagesgeld/bar jetzt, depot vorgesehen für Aktien und ETFs */
export type KontoArt = 'giro' | 'tagesgeld' | 'bar' | 'depot'

/** Feste Kennungen: Girokonto und Bargeld gibt es höchstens einmal – so legen zwei Geräte nicht doppelt an */
export const GIROKONTO = 'GIROKONTO'
export const BARGELD = 'BARGELD'

/** Prüfsumme einer Kontonummer zum Wiedererkennen beim Import (die IBAN selbst wird nie gespeichert) */
export interface KontoErkennung {
  salz: string
  wert: string
}

/** Ein Topf mit Kontostand */
export interface Konto {
  kennung: string
  name: string
  art: KontoArt
  /**
   * Kontostand zu Beginn von `startDatum` (vor dessen Buchungen) – davor und danach rechnet die App mit den Buchungen.
   * Setzen mit `mitStand` (logik/konten), damit später am selben Tag erfasste Buchungen noch zählen.
   */
  startSaldo: Cent
  /** null = Stand noch nicht eingetragen */
  startDatum: Zeitpunkt | null
  erkennung: KontoErkennung[]
  /** Zinssatz p. a. in Basispunkten (325 = 3,25 %) – nur für die Prognose */
  zinssatz: number | null
  ziel: { betrag: Cent; datum: Zeitpunkt | null } | null
  farbe: string
  archiviert: boolean
  erstelltAm: Zeitpunkt
}

// MARK: - Depot

export type WertpapierArt = 'etf' | 'aktie' | 'fonds' | 'anleihe' | 'sonstiges'

/** Ein Wertpapier in einem Depot (ETF, Aktie …) */
export interface Wertpapier {
  kennung: string
  /** Konto-Kennung des Depots */
  depot: string
  name: string
  isin: string | null
  wkn: string | null
  art: WertpapierArt
  /** Handelswährung („EUR“, „USD“ …) – nur Information, Geldflüsse sind immer Euro */
  waehrung: string
  farbe: string
  archiviert: boolean
  erstelltAm: Zeitpunkt
  /** Bestand von vor der App: so viel war bis `datum` schon eingezahlt (Stück, wenn bekannt – für FIFO) */
  vorher?: { eingezahlt: Cent; stueck: number | null; datum: Zeitpunkt } | null
}

/** Bekannter Wert eines Wertpapiers an einem Tag (z. B. aus S Broker abgelesen) */
export interface Bewertung {
  /** `${wertpapier}|${Tagesanfang}` – höchstens eine je Wertpapier und Tag */
  kennung: string
  wertpapier: string
  /** Tagesanfang */
  datum: Zeitpunkt
  /** Wert in Euro (Cent) */
  wert: Cent
  /** Stück in Millionstel, wenn bekannt */
  stueck: number | null
  /** Kurs in Handelswährung (Millionstel) und Devisenkurs (Millionstel, 1 € = x Fremdwährung) – nur Information */
  kurs: { preis: number; waehrung: string; devisenkurs: number | null } | null
  quelle: 'hand' | 'import'
}

/** Kategorie, unter der Umbuchungen gespeichert werden (zählt nie zu Einnahmen oder Ausgaben) */
export const UMBUCHUNG = 'Umbuchung'

export function istUmbuchung(e: { gegenkonto?: string | null }): boolean {
  return e.gegenkonto !== undefined && e.gegenkonto !== null
}

/** Konto einer Buchung bzw. eines Dauerauftrags (ohne Angabe: Girokonto) */
export function kontoVon(e: { konto?: string | null }): string {
  return e.konto ?? GIROKONTO
}

/** Vorlage für oft eingetragene Buchungen */
export interface Vorlage {
  kennung: string
  name: string
  titel: string
  /** null = Betrag wird beim Eintragen abgefragt */
  betrag: Cent | null
  typ: BuchungsTyp
  kategorie: string
  notiz: string
  wiederkehrend: boolean
  nutzungen: number
  erstelltAm: Zeitpunkt
  /** Konto der Buchung (fehlt/null = Girokonto); bei Umbuchungen das Konto, von dem das Geld kommt */
  konto?: string | null
  /** Gesetzt = Umbuchung von `konto` nach `gegenkonto` (Typ dann „Ausgabe“, Kategorie „Umbuchung“) */
  gegenkonto?: string | null
  /** Depot-Kauf/-Verkauf oder Dividende: Wertpapier */
  wertpapier?: string | null
}

/** Kategorie mit Symbol (Lucide-Name, z. B. „shopping-cart“) und Farbe („#34C759“) */
export interface Kategorie {
  id: string
  name: string
  typ: BuchungsTyp
  symbol: string
  farbe: string
}

/** Auffang-Kategorie, die nicht gelöscht werden kann */
export const FALLBACK = 'Sonstiges'

/** Titel oder – wenn leer – die Kategorie */
export function anzeigeTitel(e: { titel: string; kategorie: string }): string {
  return e.titel.trim() === '' ? e.kategorie : e.titel
}

export function istWiederkehrend(b: Buchung): boolean {
  return b.wiederkehrend || b.dauerauftragID !== null
}

/** Summe aller Buchungen eines Typs – ohne Umbuchungen zwischen eigenen Konten */
export function summe(liste: readonly Buchung[], typ: BuchungsTyp): Cent {
  return liste.reduce((s, b) => (b.typ === typ && !istUmbuchung(b) ? s + b.betrag : s), 0)
}

/** Nur echte Einnahmen und Ausgaben (ohne Umbuchungen) */
export function ohneUmbuchungen<T extends { gegenkonto?: string | null }>(liste: readonly T[]): T[] {
  return liste.filter((b) => !istUmbuchung(b))
}

/** Neue zufällige Kennung (UUID v4, Großbuchstaben wie in Swift) */
export function neueKennung(): string {
  return crypto.randomUUID().toUpperCase()
}

/** Alles, was die App an Daten hat (welche Arten es gibt, beschreibt das Register in `arten.ts`) */
export interface Bestand {
  buchungen: Buchung[]
  auftraege: Dauerauftrag[]
  vorlagen: Vorlage[]
  kategorien: Kategorie[]
  /** Girokonto, Tagesgeld, Bargeld, Depots (leer, solange keins angelegt ist) */
  konten: Konto[]
  /** Depot: Wertpapiere und bekannte Werte */
  wertpapiere: Wertpapier[]
  bewertungen: Bewertung[]
}

export type EintragArten = 'buchungen' | 'auftraege' | 'vorlagen' | 'konten' | 'wertpapiere' | 'bewertungen'

/**
 * Änderungssatz: alles, was eine Aktion am Bestand ändert – wird in EINER Speicher-Transaktion geschrieben.
 * Reihenfolge beim Anwenden: erst ganze Listen ersetzen (`kategorien`, `konten` …), dann `loeschen`, dann `sichern`.
 */
export interface Aenderung {
  /** Einträge anlegen oder ersetzen */
  sichern?: { [A in EintragArten]?: Bestand[A] }
  /** Einträge löschen (Kennungen) */
  loeschen?: { [A in EintragArten]?: string[] }
  /** Ganze Liste ersetzen */
  kategorien?: Kategorie[]
  konten?: Konto[]
  wertpapiere?: Wertpapier[]
  bewertungen?: Bewertung[]
}
