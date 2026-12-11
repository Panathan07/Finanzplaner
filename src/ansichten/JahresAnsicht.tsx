import { BarChart3 } from 'lucide-react'
import { Kopf, Leer, Sektion } from '../komponenten/Liste'

/** Platzhalter – wird in den nächsten Schritten mit der echten Funktion gefüllt. */
export function JahresAnsicht() {
  return (
    <>
      <Kopf titel="Jahr" />
      <Sektion>
        <Leer symbol={<BarChart3 size={44} strokeWidth={1.6} />} titel="Jahresübersicht" text="Hier kommt die Übersicht über alle Monate des Jahres hin." />
      </Sektion>
    </>
  )
}
