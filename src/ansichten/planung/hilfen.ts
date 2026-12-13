/** Reine Hilfen für den Tab „Planung“ (Port aus PlanungView.swift) */
import { istUmbuchung, type Dauerauftrag, type Konto, type Zeitpunkt } from '../../daten/modelle'
import { monatsAnfang, plusMonate, tagesAnfang } from '../../logik/datum'
import { euro } from '../../logik/geld'
import { artVon, istSparkonto, kontoName } from '../../logik/konten'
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

/** Alle aktiven Aufträge auf einen Monat umgerechnet (Cent); Sparraten getrennt als „sparen“ */
export function monatsSumme(aktive: Dauerauftrag[], konten: readonly Konto[] = []): { einnahmen: number; ausgaben: number; sparen: number } {
  let einnahmen = 0, ausgaben = 0, sparen = 0
  for (const a of aktive) {
    if (istUmbuchung(a)) {
      const von = istSparkonto(artVon(a.konto ?? 'GIROKONTO', konten)), nach = istSparkonto(artVon(a.gegenkonto!, konten))
      if (!von && nach) sparen += proMonat(a)
      else if (von && !nach) sparen -= proMonat(a)
    } else if (a.typ === 'Einnahme') einnahmen += proMonat(a)
    else ausgaben += proMonat(a)
  }
  return { einnahmen, ausgaben, sparen }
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

/** „+ 12,00 €“ / „− 12,00 €“ – Umbuchungen ohne Vorzeichen */
export function betragMitVorzeichen(a: Pick<Dauerauftrag, 'typ' | 'betrag' | 'gegenkonto'>): string {
  if (istUmbuchung(a)) return euro(a.betrag)
  return (a.typ === 'Einnahme' ? '+ ' : '− ') + euro(a.betrag)
}

/** Farbklasse für Beträge: grün/rot, Umbuchungen in der Akzentfarbe */
export function betragFarbe(a: Pick<Dauerauftrag, 'typ' | 'gegenkonto'>): string {
  return istUmbuchung(a) ? 'akzent' : a.typ === 'Einnahme' ? 'gruen' : 'rot'
}

/** „Girokonto → Tagesgeld“ für Umbuchungen, sonst null */
export function umbuchungZiel(a: Pick<Dauerauftrag, 'konto' | 'gegenkonto'>, konten: readonly Konto[]): string | null {
  return istUmbuchung(a) ? `${kontoName(a.konto, konten)} → ${kontoName(a.gegenkonto, konten)}` : null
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
    if (!istUmbuchung(t.auftrag)) g.saldo += t.auftrag.typ === 'Einnahme' ? t.auftrag.betrag : -t.auftrag.betrag
  }
  return [...gruppen.values()].sort((a, b) => a.monat - b.monat)
}
