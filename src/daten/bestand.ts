/** Umwandeln zwischen dem gespeicherten Bestand und dem Datenstand des Abgleichs */
import { leererStand, type SyncDaten } from '../sync/abgleich'
import type { Bestand } from './speicher'

export function alsSyncDaten(b: Bestand): SyncDaten {
  const d = leererStand()
  for (const e of b.buchungen) d.buchungen[e.kennung] = e
  for (const e of b.auftraege) d.auftraege[e.kennung] = e
  for (const e of b.vorlagen) d.vorlagen[e.kennung] = e
  d.kategorien = b.kategorien
  for (const k of b.konten ?? []) d.konten![k.kennung] = k
  for (const w of b.wertpapiere ?? []) d.wertpapiere![w.kennung] = w
  for (const w of b.bewertungen ?? []) d.bewertungen![w.kennung] = w
  return d
}

export function alsBestand(d: SyncDaten): Bestand {
  return {
    buchungen: Object.values(d.buchungen),
    auftraege: Object.values(d.auftraege),
    vorlagen: Object.values(d.vorlagen ?? {}),
    kategorien: d.kategorien,
    konten: Object.values(d.konten ?? {}),
    wertpapiere: Object.values(d.wertpapiere ?? {}),
    bewertungen: Object.values(d.bewertungen ?? {}),
  }
}
