import { Settings } from 'lucide-react'
import { Kopf, Leer, Sektion } from '../komponenten/Liste'

/** Platzhalter – wird in den nächsten Schritten mit der echten Funktion gefüllt. */
export function EinstellungenAnsicht() {
  return (
    <>
      <Kopf titel="Einstellungen" />
      <Sektion>
        <Leer symbol={<Settings size={44} strokeWidth={1.6} />} titel="Einstellungen" text="Hier kommen Kategorien, Darstellung und Kategorie-Vorschläge hin." />
      </Sektion>
    </>
  )
}
