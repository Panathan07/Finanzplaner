/** Bank-Import: Kategorie für einen Umsatz finden, Hilfen für den Abgleich */
import {
  FALLBACK, type Buchung, type BuchungsTyp, type Dauerauftrag, type Kategorie, type Zeitpunkt,
} from '../../../daten/modelle'
import type { Cent } from '../../geld'
import { normalisiert, THEMEN, themaPasstZu, verlaufAus, vorschlagen } from '../../vorschlag'
import { MAX_ABWEICHUNG, type Sicherheit, TAG } from './typen'
import { spielraum } from './auftrag'

/** Buchungstext der Bank → Thema */
const BUCHUNGSTEXT: [RegExp, string][] = [
  [/bargeld|geldautomat|auszahlung/i, 'Bargeld'],
  [/entgelt|abschluss|kontof|geb[üu]hr/i, 'Steuern & Gebühren'],
  [/zins|dividende|ertrag|aussch[üu]ttung|wertpapier/i, 'Zinsen & Dividenden'],
  [/lohn|gehalt|bez[üu]ge/i, 'Gehalt'],
  [/rente/i, 'Rente'],
]

/** Vorhandene Kategorie zu einem Thema („Steuern & Gebühren“ → z. B. „Gebühren“), sonst null */
export function vorhandeneZuThema(kategorien: readonly Kategorie[], name: string, typ: BuchungsTyp): string | null {
  const th = THEMEN.find((x) => x.name === name && x.typ === typ)
  if (!th) return null
  return kategorien.find((k) => k.typ === typ && k.name !== FALLBACK && themaPasstZu(th, normalisiert(k.name)))?.name ?? null
}

/** Thema ohne eigene Kategorie → verwandte vorhandene (z. B. Fitnessstudio → Freizeit, solange es keine Kategorie „Sport“ gibt) */
const VERWANDT: Record<string, string> = { Sport: 'Freizeit', Reisen: 'Freizeit' }

function verwandteKategorie(v: ReturnType<typeof vorschlagen>, typ: BuchungsTyp, kategorien: readonly Kategorie[]): string | null {
  if (v?.art !== 'neu' || !(v.name in VERWANDT)) return null
  return vorhandeneZuThema(kategorien, VERWANDT[v.name], typ)
}

export function kategorieFuer(
  titel: string,
  notiz: string,
  buchungstext: string,
  typ: BuchungsTyp,
  verlauf: ReturnType<typeof verlaufAus>,
  kategorien: readonly Kategorie[],
): { kategorie: string; sicherheit: Sicherheit } {
  // 1. Bezeichnung (früheres Verhalten, Kategoriename, Händler-Stichwörter)
  const a = vorschlagen(titel, typ, verlauf, kategorien)
  if (a?.art === 'vorhanden') return { kategorie: a.name, sicherheit: a.grund === 'verlauf' ? 'sicher' : 'wahrscheinlich' }
  const nah = verwandteKategorie(a, typ, kategorien)
  if (nah) return { kategorie: nah, sicherheit: 'wahrscheinlich' }
  // 2. Buchungstext der Bank (Gehalt, Abschluss, Geldautomat …)
  for (const [muster, thema] of BUCHUNGSTEXT) {
    if (!muster.test(buchungstext)) continue
    const k = vorhandeneZuThema(kategorien, thema, typ)
    if (k) return { kategorie: k, sicherheit: 'wahrscheinlich' }
  }
  // 3. Kerninhalt des Verwendungszwecks
  if (notiz !== '') {
    const b = vorschlagen(notiz, typ, verlauf, kategorien)
    if (b?.art === 'vorhanden') return { kategorie: b.name, sicherheit: 'wahrscheinlich' }
    const nahB = verwandteKategorie(b, typ, kategorien)
    if (nahB) return { kategorie: nahB, sicherheit: 'wahrscheinlich' }
  }
  return { kategorie: FALLBACK, sicherheit: 'pruefen' }
}

// MARK: - Vorschau

export const datumKurz = (t: Zeitpunkt) => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })

/**
 * Zeitfenster für die automatische Erkennung: ein halber Abstand des Dauerauftrags, höchstens ein halber Monat
 * (15 Tage). Bei wöchentlichen Aufträgen bleibt es bei wenigen Tagen.
 */
export function fenster(a: Pick<Dauerauftrag, 'intervall' | 'einheit'> | undefined): number {
  return a ? Math.min(15 * TAG, spielraum(a)) : 5 * TAG
}

export const euroKurz = (c: Cent) => `${(c / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`

/** Wörter ab 3 Buchstaben (normalisiert) */
const woerter = (t: string) => new Set(normalisiert(t).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3))

/** Dauerauftrag → Bezeichnungen (normalisiert) seiner Buchungen – einmal je Import statt bei jedem Vergleich */
export function namenJeAuftrag(buchungen: readonly Buchung[]): Map<string, Set<string>> {
  const m = new Map<string, Set<string>>()
  for (const b of buchungen) {
    if (b.dauerauftragID === null) continue
    const s = m.get(b.dauerauftragID) ?? new Set<string>()
    s.add(normalisiert(b.titel))
    m.set(b.dauerauftragID, s)
  }
  return m
}

/**
 * Gehört der Bankumsatz (trotz anderem Betrag) zur Buchung des Dauerauftrags? Der Betrag darf
 * höchstens um die Hälfte (oder um bis zu 40 €) abweichen, und Kategorie oder Name müssen passen – oder derselbe Name
 * wurde früher schon diesem Dauerauftrag zugeordnet (`namen` aus `namenJeAuftrag`).
 */
export function passtZumAuftrag(geplant: Buchung, bank: Buchung, namen: ReadonlyMap<string, ReadonlySet<string>>): boolean {
  const verhaeltnis = bank.betrag / Math.max(geplant.betrag, 1)
  const imRahmen = (verhaeltnis >= 0.5 && verhaeltnis <= 2) || Math.abs(bank.betrag - geplant.betrag) <= MAX_ABWEICHUNG
  if (!imRahmen) return false
  if (geplant.kategorie === bank.kategorie && bank.kategorie !== FALLBACK) return true
  const a = woerter(geplant.titel)
  for (const w of woerter(bank.titel)) if (a.has(w)) return true
  return geplant.dauerauftragID !== null && (namen.get(geplant.dauerauftragID)?.has(normalisiert(bank.titel)) ?? false)
}
