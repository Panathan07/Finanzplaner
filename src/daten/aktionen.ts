/** Abläufe, die Logik und Speicher verbinden (ohne Oberfläche) */
import { faelligeBuchungen } from '../logik/planer'
import { zusammenfuehren } from '../sync/abgleich'
import { altdateiLesen } from '../sync/altdatei'
import { alsBestand, alsSyncDaten } from './bestand'
import { bestandErsetzen, bestandLaden, sichern } from './speicher'

/** Fällige Termine aller Daueraufträge eintragen (beim Start und beim Zurückkehren in die App) */
export async function planerAusfuehren(stichtag = Date.now()): Promise<number> {
  const { auftraege, bewertungen } = await bestandLaden()
  const neu = faelligeBuchungen(auftraege, stichtag, bewertungen ?? [])
  if (neu.buchungen.length === 0) return 0
  await sichern('buchungen', neu.buchungen)
  await sichern('auftraege', neu.auftraege)
  return neu.buchungen.length
}

export interface UebernahmeErgebnis {
  buchungen: number
  auftraege: number
  kategorien: number
}

/**
 * Speicherdatei der bisherigen App übernehmen. Was schon da ist, bleibt; gleiche Einträge werden
 * erkannt (kein Duplikat), nichts wird gelöscht.
 */
export async function altdateiUebernehmen(text: string): Promise<UebernahmeErgebnis> {
  const alt = altdateiLesen(text)
  const lokal = alsSyncDaten(await bestandLaden())
  const zusammen = zusammenfuehren(null, lokal, { ...alt, geloescht: {} }, false)
  await bestandErsetzen(alsBestand(zusammen))
  return {
    buchungen: Object.keys(alt.buchungen).length,
    auftraege: Object.keys(alt.auftraege).length,
    kategorien: alt.kategorien.length,
  }
}
