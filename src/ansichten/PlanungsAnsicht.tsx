import { CalendarClock } from 'lucide-react'
import { Kopf, Leer, Sektion } from '../komponenten/Liste'

/** Platzhalter – wird in den nächsten Schritten mit der echten Funktion gefüllt. */
export function PlanungsAnsicht() {
  return (
    <>
      <Kopf titel="Planung" />
      <Sektion>
        <Leer symbol={<CalendarClock size={44} strokeWidth={1.6} />} titel="Keine Daueraufträge" text="Hier legst du bald regelmäßige Einnahmen und Ausgaben an, z. B. Miete oder Gehalt." />
      </Sektion>
    </>
  )
}
