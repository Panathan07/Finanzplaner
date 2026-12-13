/** Bank-Import: Daueraufträge zuordnen oder neu anlegen */
import { anzeigeTitel, istUmbuchung, kontoVon, type Dauerauftrag, type Zeitpunkt } from '../../../daten/modelle'
import { normalisiert } from '../../vorschlag'
import { type BankVorschau, type NeuerAuftrag, type Posten, TAG } from './typen'
import { wieAuftrag } from './vorschau'

/** Wie weit die Buchung eines Dauerauftrags vom Bankdatum entfernt sein darf: ein halber Abstand, mindestens 3 Tage */
export function spielraum(a: Pick<Dauerauftrag, 'intervall' | 'einheit'>): number {
  const tage = { tage: 1, wochen: 7, monate: 30, jahre: 365 }[a.einheit] * Math.max(a.intervall, 1)
  return Math.max(3, Math.floor(tage / 2)) * TAG
}

/** Daueraufträge, zu denen der Posten von Hand zugeordnet werden kann (gleicher Typ und gleiche Kategorie bzw. gleiche Umbuchung) */
export function passendeAuftraege(vorschau: BankVorschau, p: Posten): Dauerauftrag[] {
  if (p.status !== 'neu' && p.status !== 'aehnlich' && !(p.bezug && !p.bezug.automatisch)) return []
  return vorschau.auftraege.filter((a) => a.typ === p.buchung.typ && a.kategorie === p.buchung.kategorie
    && (!istUmbuchung(a) || (kontoVon(a) === kontoVon(p.buchung) && a.gegenkonto === p.buchung.gegenkonto)))
}

/**
 * Posten von Hand einem Dauerauftrag zuordnen (oder mit `null` lösen). Liegt eine noch nicht zugeordnete
 * Buchung dieses Auftrags in der Nähe, wird sie durch den Bankumsatz ersetzt – sonst kommt er als neue
 * Buchung des Auftrags dazu.
 */
export function auftragZuordnen(vorschau: BankVorschau, posten: readonly Posten[], nr: number, kennung: string | null): Posten[] {
  const belegt = new Set(posten.filter((p) => p.nr !== nr && p.bezug?.ersetzt).map((p) => p.bezug!.ersetzt!))
  return posten.map((p) => {
    if (p.nr !== nr) return p
    if (kennung === null) return { ...p, bezug: null }
    const a = vorschau.auftraege.find((x) => x.kennung === kennung)
    if (!a) return p
    const naechste = vorschau.auftragsBuchungen
      .filter((b) => b.dauerauftragID === kennung && !belegt.has(b.kennung) && Math.abs(b.datum - p.buchung.datum) <= spielraum(a))
      .sort((x, y) => Math.abs(x.datum - p.buchung.datum) - Math.abs(y.datum - p.buchung.datum))[0]
    return {
      ...p,
      aktiv: true,
      sicherheit: 'sicher',
      buchung: wieAuftrag(p.buchung, a),
      neuerAuftrag: null,
      bezug: {
        kennung, titel: anzeigeTitel(a), ersetzt: naechste?.kennung ?? null, betragAlt: a.betrag,
        // nur vorausgewählt, wenn der Umsatz einen Termin ersetzt (eine Nachzahlung o. Ä. ändert den Auftrag nicht)
        anpassen: naechste !== undefined && a.betrag !== p.buchung.betrag, automatisch: false,
      },
    }
  })
}

/** Kategorien für Abos (Streaming, Mitgliedschaften …) */
export function istAboKategorie(name: string): boolean {
  return /\babo|abonnement|streaming|mitgliedschaft/.test(normalisiert(name))
}

/** Für ein Abo ohne Dauerauftrag lässt sich ein neuer Dauerauftrag anlegen */
export function aboMoeglich(vorschau: BankVorschau, p: Posten): boolean {
  if (p.bezug || (p.status !== 'neu' && p.status !== 'aehnlich')) return false
  if (!istAboKategorie(p.buchung.kategorie)) return false
  const name = normalisiert(p.buchung.titel)
  return !vorschau.auftraege.some((a) => a.typ === p.buchung.typ && normalisiert(a.titel) === name)
}

/** Rhythmus aus den Abständen der Umsätze schätzen (ohne Anhaltspunkt: monatlich) */
export function rhythmusSchaetzen(daten: readonly Zeitpunkt[]): NeuerAuftrag {
  const sortiert = [...daten].sort((a, b) => a - b)
  const abstaende = sortiert.slice(1).map((d, i) => (d - sortiert[i]) / TAG).filter((t) => t > 0).sort((a, b) => a - b)
  if (abstaende.length === 0) return { intervall: 1, einheit: 'monate' }
  const t = abstaende[Math.floor(abstaende.length / 2)]
  if (t <= 10) return { intervall: 1, einheit: 'wochen' }
  if (t <= 20) return { intervall: 2, einheit: 'wochen' }
  if (t <= 45) return { intervall: 1, einheit: 'monate' }
  if (t <= 120) return { intervall: 3, einheit: 'monate' }
  if (t <= 240) return { intervall: 6, einheit: 'monate' }
  return { intervall: 1, einheit: 'jahre' }
}

/** Gleicher Name und Typ (für Änderungen, die für alle Umsätze eines Händlers gelten) */
export function gleicheArt(a: Posten, b: Posten): boolean {
  return a.buchung.typ === b.buchung.typ && normalisiert(a.buchung.titel) === normalisiert(b.buchung.titel)
}

/** Neuen Dauerauftrag für diesen Posten und alle gleichnamigen ein- (Rhythmus) oder ausschalten (null) */
export function neuenAuftragSetzen(vorschau: BankVorschau, posten: readonly Posten[], nr: number, rhythmus: NeuerAuftrag | 'schaetzen' | null): Posten[] {
  const ziel = posten.find((p) => p.nr === nr)
  if (!ziel) return [...posten]
  const gruppe = posten.filter((p) => gleicheArt(p, ziel) && (p.nr === nr || aboMoeglich(vorschau, p)))
  const r = rhythmus === 'schaetzen' ? rhythmusSchaetzen(gruppe.map((p) => p.buchung.datum)) : rhythmus
  const nrn = new Set(gruppe.map((p) => p.nr))
  return posten.map((p) => (nrn.has(p.nr) ? { ...p, neuerAuftrag: r, aktiv: r ? true : p.aktiv } : p))
}
