/**
 * Liest die Speicherdatei der bisherigen iPhone-/Mac-App („Finanzen-Sync.json“, Format „Finanzen-Sync“ v1)
 * und wandelt sie in den Datenstand der Web-App um.
 *
 * Unterschiede des alten Formats: Daten als Sekunden seit 2001, Beträge als Text („4.4“),
 * Kategorien mit SF-Symbol und Farbe als rot/gruen/blau (0…1).
 */
import type { Buchung, BuchungsTyp, Dauerauftrag, Einheit, EndeArt, Kategorie } from '../daten/modelle'
import { ausAppleDatum } from '../logik/datum'
import { lucideFuerSF } from '../logik/symbole'
import { leererStand, type SyncDaten } from './abgleich'

export class AltdateiFehler extends Error {}

/** „415“, „4.4“, „12.345“, „-3.5“ (Swift-Decimal-Text) → Cent */
export function centAusDezimaltext(text: string): number {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text.trim())
  if (!m) return 0
  const nachkomma = (m[3] ?? '').padEnd(3, '0')
  // auf ganze Cent runden (dritte Nachkommastelle entscheidet)
  const cent = Number(m[2]) * 100 + Number(nachkomma.slice(0, 2)) + (Number(nachkomma[2]) >= 5 ? 1 : 0)
  return m[1] ? -cent : cent
}

function hex(rot: number, gruen: number, blau: number): string {
  const teil = (x: number) => Math.round(Math.min(Math.max(x, 0), 1) * 255).toString(16).padStart(2, '0')
  return `#${teil(rot)}${teil(gruen)}${teil(blau)}`.toUpperCase()
}

const typ = (t: unknown): BuchungsTyp => (t === 'Einnahme' ? 'Einnahme' : 'Ausgabe')
const einheiten: Einheit[] = ['tage', 'wochen', 'monate', 'jahre']
const endeArten: EndeArt[] = ['nie', 'datum', 'anzahl']

/* eslint-disable @typescript-eslint/no-explicit-any */
export function altdateiLesen(text: string): SyncDaten {
  let json: any
  try {
    json = JSON.parse(text)
  } catch {
    throw new AltdateiFehler('Die Datei ist keine gültige Speicherdatei.')
  }
  if (json?.format !== 'Finanzen-Sync') throw new AltdateiFehler('Die Datei ist keine Speicherdatei der Finanzen-App.')
  if ((json.version ?? 1) > 1) throw new AltdateiFehler('Die Speicherdatei stammt von einer neueren App-Version.')

  const d = json.daten ?? {}
  const stand = leererStand()

  for (const [k, b] of Object.entries<any>(d.buchungen ?? {})) {
    const kennung = k.toUpperCase()
    const buchung: Buchung = {
      kennung,
      titel: String(b.titel ?? ''),
      betrag: centAusDezimaltext(String(b.betrag ?? '0')),
      datum: ausAppleDatum(Number(b.datum ?? 0)),
      typ: typ(b.typ),
      kategorie: String(b.kategorie ?? 'Sonstiges'),
      notiz: String(b.notiz ?? ''),
      wiederkehrend: Boolean(b.wiederkehrend),
      dauerauftragID: b.dauerauftragID ? String(b.dauerauftragID).toUpperCase() : null,
    }
    stand.buchungen[kennung] = buchung
  }

  for (const [k, a] of Object.entries<any>(d.auftraege ?? {})) {
    const kennung = k.toUpperCase()
    const auftrag: Dauerauftrag = {
      kennung,
      titel: String(a.titel ?? ''),
      betrag: centAusDezimaltext(String(a.betrag ?? '0')),
      typ: typ(a.typ),
      kategorie: String(a.kategorie ?? 'Sonstiges'),
      notiz: String(a.notiz ?? ''),
      start: ausAppleDatum(Number(a.start ?? 0)),
      intervall: Math.max(1, Number(a.intervall ?? 1)),
      einheit: einheiten.includes(a.einheit) ? a.einheit : 'monate',
      endeArt: endeArten.includes(a.endeArt) ? a.endeArt : 'nie',
      ende: ausAppleDatum(Number(a.ende ?? 0)),
      anzahl: Number(a.anzahl ?? 12),
      pausiert: Boolean(a.pausiert),
      gebuchtBis: a.gebuchtBis === undefined || a.gebuchtBis === null ? null : ausAppleDatum(Number(a.gebuchtBis)),
      erstelltAm: ausAppleDatum(Number(a.erstelltAm ?? 0)),
    }
    stand.auftraege[kennung] = auftrag
  }

  stand.kategorien = (d.kategorien ?? []).map((k: any): Kategorie => ({
    id: String(k.id).toUpperCase(),
    name: String(k.name ?? ''),
    typ: typ(k.typRaw),
    symbol: lucideFuerSF(String(k.symbol ?? '')),
    farbe: hex(Number(k.rot ?? 0.5), Number(k.gruen ?? 0.5), Number(k.blau ?? 0.5)),
  }))

  for (const [k, t] of Object.entries<any>(d.geloescht ?? {})) stand.geloescht[k.toUpperCase()] = ausAppleDatum(Number(t))
  return stand
}
