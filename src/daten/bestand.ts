/** Umwandeln zwischen dem gespeicherten Bestand und dem Datenstand des Abgleichs (über das Register) */
import { leererStand, type SyncDaten } from '../sync/abgleich'
import { EINTRAG_ARTEN } from './arten'
import type { Bestand } from './modelle'

export function alsSyncDaten(b: Bestand): SyncDaten {
  const d = leererStand()
  for (const art of EINTRAG_ARTEN) {
    const ziel = d[art] as Record<string, unknown>
    for (const e of b[art]) ziel[e.kennung] = e
  }
  d.kategorien = b.kategorien
  return d
}

export function alsBestand(d: SyncDaten): Bestand {
  const b = { kategorien: d.kategorien } as Record<string, unknown>
  for (const art of EINTRAG_ARTEN) b[art] = Object.values(d[art] ?? {})
  return b as unknown as Bestand
}
