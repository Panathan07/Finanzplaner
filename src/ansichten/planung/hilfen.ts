/** Reine Hilfen für den Tab „Planung“ (Port aus PlanungView.swift) */
import type { Dauerauftrag, Zeitpunkt } from '../../daten/modelle'
import { monatsAnfang, plusMonate, tagesAnfang } from '../../logik/datum'
import { euro } from '../../logik/geld'
import { geplanteTermine, istBeendet, naechsterTermin, proMonat, verbleibend, type GeplanterTermin } from '../../logik/planer'

/** Aktiv (nach nächstem Termin sortiert), pausiert und beendet – wie in der App */
export function abschnitte(auftraege: Dauerauftrag[]) {
  const sortiert = [...auftraege].sort((a, b) => a.erstelltAm - b.erstelltAm)
  const mitTermin = sortiert.map((a) => ({ a, n: naechsterTermin(a) }))
  const aktive = mitTermin
    .filter((x) => !x.a.pausiert && x.n !== null)
    .sort((x, y) => (x.n ?? Infinity) - (y.n ?? Infinity))
    .map((x) => x.a)
  const pausierte = mitTermin.filter((x) => x.a.pausiert && x.n !== null).map((x) => x.a)
  const beendete = mitTermin.filter((x) => x.n === null).map((x) => x.a)
  return { aktive, pausierte, beendete }
}

/** Alle aktiven Aufträge auf einen Monat umgerechnet (Cent) */
export function monatsSumme(aktive: Dauerauftrag[]): { einnahmen: number; ausgaben: number } {
  let einnahmen = 0, ausgaben = 0
  for (const a of aktive) {
    if (a.typ === 'Einnahme') einnahmen += proMonat(a)
    else ausgaben += proMonat(a)
  }
  return { einnahmen, ausgaben }
}

export const datumKurz = (t: Zeitpunkt) => new Date(t).toLocaleDateString('de-DE')

/** „Nächster: 1.1.2027 · noch 3×“ / „Pausiert“ / „Beendet“ */
export function statusText(a: Dauerauftrag): string {
  if (istBeendet(a)) return 'Beendet'
  if (a.pausiert) return 'Pausiert'
  const n = naechsterTermin(a)
  let text = 'Nächster: ' + (n === null ? '–' : datumKurz(n))
  const rest = verbleibend(a)
  if (rest !== null) text += ` · noch ${rest}×`
  return text
}

/** „+ 12,00 €“ / „− 12,00 €“ */
export function betragMitVorzeichen(a: Pick<Dauerauftrag, 'typ' | 'betrag'>): string {
  return (a.typ === 'Einnahme' ? '+ ' : '− ') + euro(a.betrag)
}

export interface VorschauGruppe {
  monat: Zeitpunkt
  termine: GeplanterTermin[]
  saldo: number
}

/** Geplante Termine ab heute für `monate` Monate, nach Monat gruppiert */
export function vorschau(auftraege: Dauerauftrag[], monate: number, jetzt: Zeitpunkt = Date.now()): VorschauGruppe[] {
  const heute = tagesAnfang(jetzt)
  const bis = plusMonate(heute, monate)
  const gruppen = new Map<Zeitpunkt, VorschauGruppe>()
  for (const t of geplanteTermine(auftraege, heute, bis)) {
    const m = monatsAnfang(t.datum)
    let g = gruppen.get(m)
    if (!g) { g = { monat: m, termine: [], saldo: 0 }; gruppen.set(m, g) }
    g.termine.push(t)
    g.saldo += t.auftrag.typ === 'Einnahme' ? t.auftrag.betrag : -t.auftrag.betrag
  }
  return [...gruppen.values()].sort((a, b) => a.monat - b.monat)
}
