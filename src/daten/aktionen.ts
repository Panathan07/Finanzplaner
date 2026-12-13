/** Abläufe, die Logik und Speicher verbinden (ohne Oberfläche) */
import { faelligEintragen } from '../anwendung/dauerauftraege'
import { zusammenfuehren } from '../sync/abgleich'
import { altdateiLesen } from '../sync/altdatei'
import { alsBestand, alsSyncDaten } from './bestand'
import { anwenden, bestandErsetzen, bestandLaden } from './speicher'
import { aenderungProtokollieren } from './protokoll'
import { neuLaden } from './store'

/** Fällige Termine aller Daueraufträge eintragen (beim Start und beim Zurückkehren in die App) */
export async function planerAusfuehren(stichtag = Date.now()): Promise<number> {
  const vorher = await bestandLaden()
  const neu = faelligEintragen(vorher.auftraege, vorher.bewertungen, stichtag)
  const anzahl = neu.sichern?.buchungen?.length ?? 0
  if (anzahl === 0) return 0
  await anwenden(neu)   // Buchungen und Auftragsstand zusammen oder gar nicht
  void aenderungProtokollieren(vorher, neu, 'Planer')   // auch beim Start, bevor der Store läuft
  await neuLaden(null)          // gleich anzeigen
  return anzahl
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
