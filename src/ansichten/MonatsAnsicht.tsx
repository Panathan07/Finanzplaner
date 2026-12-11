import { Calendar } from 'lucide-react'
import { Kopf, Leer, Sektion } from '../komponenten/Liste'

/** Platzhalter – wird in den nächsten Schritten mit der echten Funktion gefüllt. */
export function MonatsAnsicht() {
  return (
    <>
      <Kopf titel="Finanzplaner" />
      <Sektion>
        <Leer symbol={<Calendar size={44} strokeWidth={1.6} />} titel="Noch keine Buchungen" text="Hier erscheinen bald deine Einnahmen und Ausgaben – nach Tagen sortiert, mit Monatsübersicht." />
      </Sektion>
    </>
  )
}
