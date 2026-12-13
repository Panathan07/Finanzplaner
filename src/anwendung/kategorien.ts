/**
 * Reine Funktionen für die Kategorie-Verwaltung in den Einstellungen
 * (entspricht KategorieFormView.speichern/loeschen/umbenennen und KategorienSpeicher in Swift).
 * Listen werden nie verändert, sondern neu zurückgegeben.
 */
import {
  FALLBACK, neueKennung, type Aenderung, type Bestand, type Buchung, type BuchungsTyp, type Dauerauftrag, type Kategorie, type Vorlage,
} from '../daten/modelle'
import { farbeAusHex, listeFuer } from '../logik/kategorien'

/** Name ohne Leerzeichen am Anfang/Ende */
export function sauber(name: string): string {
  return name.trim()
}

/** Gibt es den Namen bei diesem Typ schon (bei einer anderen Kategorie)? Groß-/Kleinschreibung egal. */
export function nameDoppelt(alle: Kategorie[], typ: BuchungsTyp, name: string, eigeneId?: string): boolean {
  const n = sauber(name).toLowerCase()
  return listeFuer(alle, typ).some((k) => k.id !== eigeneId && k.name.toLowerCase() === n)
}

/** Anzahl Buchungen pro Kategorie – Schlüssel „Typ|Name“ */
export function anzahlProKategorie(buchungen: readonly Buchung[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const b of buchungen) {
    const s = `${b.typ}|${b.kategorie}`
    m.set(s, (m.get(s) ?? 0) + 1)
  }
  return m
}

/** „1 Buchung“ / „3 Buchungen“ */
export function buchungenText(anzahl: number): string {
  return anzahl === 1 ? '1 Buchung' : `${anzahl} Buchungen`
}

/** Was sich bei Buchungen, Daueraufträgen und Vorlagen ändert (nur die geänderten Einträge) */
export interface Umbenennung {
  buchungen: Buchung[]
  auftraege: Dauerauftrag[]
  vorlagen: Vorlage[]
}

/**
 * Überträgt einen neuen Kategorie-Namen auf alle Buchungen, Daueraufträge und Vorlagen dieses Typs.
 * (Swift ändert Buchungen und Vorlagen; Daueraufträge kommen hier dazu, damit künftige Termine
 * nicht wieder unter dem alten Namen eingetragen werden.)
 */
export function umbenennen(
  daten: { buchungen: readonly Buchung[]; auftraege: readonly Dauerauftrag[]; vorlagen: readonly Vorlage[] },
  typ: BuchungsTyp,
  alt: string,
  neu: string,
): Umbenennung {
  if (alt === neu) return { buchungen: [], auftraege: [], vorlagen: [] }
  const betroffen = (e: { typ: BuchungsTyp; kategorie: string }) => e.typ === typ && e.kategorie === alt
  return {
    buchungen: daten.buchungen.filter(betroffen).map((b) => ({ ...b, kategorie: neu })),
    auftraege: daten.auftraege.filter(betroffen).map((a) => ({ ...a, kategorie: neu })),
    vorlagen: daten.vorlagen.filter(betroffen).map((v) => ({ ...v, kategorie: neu })),
  }
}

/** Eingaben aus dem Formular */
export interface KategorieEingabe {
  name: string
  symbol: string
  farbe: string
}

/**
 * Sichert das Formular: bestehende Kategorie ändern oder neue anhängen.
 * „Sonstiges“ behält immer seinen Namen. Liefert die neue Liste und – bei Umbenennung – alten und neuen Namen.
 */
export function kategorieSpeichern(
  alle: Kategorie[],
  bestehend: Kategorie | null,
  typ: BuchungsTyp,
  eingabe: KategorieEingabe,
): { liste: Kategorie[]; umbenannt: { alt: string; neu: string } | null; kategorie: Kategorie } {
  const name = sauber(eingabe.name)
  const farbe = eingabe.farbe.toUpperCase()
  if (bestehend) {
    const geaendert: Kategorie = {
      ...bestehend,
      name: bestehend.name === FALLBACK ? bestehend.name : name,
      symbol: eingabe.symbol,
      farbe,
    }
    const liste = alle.map((k) => (k.id === bestehend.id ? geaendert : k))
    const umbenannt = geaendert.name !== bestehend.name ? { alt: bestehend.name, neu: geaendert.name } : null
    return { liste, umbenannt, kategorie: geaendert }
  }
  const neu: Kategorie = { id: neueKennung(), name, typ, symbol: eingabe.symbol, farbe }
  return { liste: [...alle, neu], umbenannt: null, kategorie: neu }
}

/** Kategorie löschen – „Sonstiges“ bleibt immer erhalten (wie `KategorienSpeicher.loeschen`) */
export function kategorieLoeschen(alle: Kategorie[], id: string): Kategorie[] {
  const k = alle.find((x) => x.id === id)
  if (!k || k.name === FALLBACK) return alle
  return alle.filter((x) => x.id !== id)
}

/** Umbenennung als Änderungssatz (nur geänderte Einträge) */
function alsAenderung(u: Umbenennung): Aenderung {
  return { sichern: { buchungen: u.buchungen, auftraege: u.auftraege, vorlagen: u.vorlagen } }
}

/**
 * Formular sichern als EIN Änderungssatz: Kategorienliste und – bei Umbenennung – der neue Name
 * in allen Buchungen, Daueraufträgen und Vorlagen.
 */
export function kategorieSichern(
  bestand: Pick<Bestand, 'kategorien' | 'buchungen' | 'auftraege' | 'vorlagen'>,
  bestehend: Kategorie | null,
  typ: BuchungsTyp,
  eingabe: KategorieEingabe,
): { aenderung: Aenderung; kategorie: Kategorie } {
  const r = kategorieSpeichern(bestand.kategorien, bestehend, typ, eingabe)
  const u = r.umbenannt ? umbenennen(bestand, typ, r.umbenannt.alt, r.umbenannt.neu) : null
  return { aenderung: { ...(u ? alsAenderung(u) : {}), kategorien: r.liste }, kategorie: r.kategorie }
}

/** Kategorie entfernen als EIN Änderungssatz: ihre Einträge wandern nach „Sonstiges“ */
export function kategorieEntfernen(
  bestand: Pick<Bestand, 'kategorien' | 'buchungen' | 'auftraege' | 'vorlagen'>,
  kategorie: Kategorie,
): Aenderung {
  if (kategorie.name === FALLBACK) return {}
  const u = umbenennen(bestand, kategorie.typ, kategorie.name, FALLBACK)
  return { ...alsAenderung(u), kategorien: kategorieLoeschen(bestand.kategorien, kategorie.id) }
}

/**
 * Ziehen & Ablegen: Kategorie innerhalb ihres Typs an Position `ziel` setzen
 * (wie `verschieben(_:von:nach:)`). Gesamtliste danach: erst Ausgaben, dann Einnahmen.
 */
export function verschiebenNach(alle: Kategorie[], id: string, ziel: number): Kategorie[] {
  const k = alle.find((x) => x.id === id)
  if (!k) return alle
  const teil = listeFuer(alle, k.typ)
  const von = teil.findIndex((x) => x.id === id)
  const nach = Math.max(0, Math.min(teil.length - 1, ziel))
  if (von === nach) return alle
  teil.splice(von, 1)
  teil.splice(nach, 0, k)
  const ausgaben = k.typ === 'Ausgabe' ? teil : listeFuer(alle, 'Ausgabe')
  const einnahmen = k.typ === 'Einnahme' ? teil : listeFuer(alle, 'Einnahme')
  return [...ausgaben, ...einnahmen]
}

/** Zwei Farben ungefähr gleich? (für die Markierung in der Palette, Abweichung < 0,02 je Kanal) */
export function farbenGleich(a: string, b: string): boolean {
  const x = farbeAusHex(a)
  const y = farbeAusHex(b)
  if (!x || !y) return false
  return Math.abs(x[0] - y[0]) < 0.02 && Math.abs(x[1] - y[1]) < 0.02 && Math.abs(x[2] - y[2]) < 0.02
}
