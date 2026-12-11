import { Table2 } from 'lucide-react'
import { Kopf, Leer, Sektion } from '../komponenten/Liste'

/** Platzhalter – wird in den nächsten Schritten mit der echten Funktion gefüllt. */
export function DatenAnsicht() {
  return (
    <>
      <Kopf titel="Daten" />
      <Sektion>
        <Leer symbol={<Table2 size={44} strokeWidth={1.6} />} titel="Daten & Synchronisierung" text="Hier kommen CSV-Export und -Import, die Notfall-Sicherung und der automatische Abgleich zwischen iPhone und Mac hin." />
      </Sektion>
    </>
  )
}
