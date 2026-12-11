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

/** Summe aller Buchungen eines Typs */
export function summe(liste: Buchung[], typ: BuchungsTyp): Cent {
  return liste.reduce((s, b) => (b.typ === typ ? s + b.betrag : s), 0)
}

/** Neue zufällige Kennung (UUID v4, Großbuchstaben wie in Swift) */
export function neueKennung(): string {
  return crypto.randomUUID().toUpperCase()
}
