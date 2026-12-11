import { PieChart } from 'lucide-react'

/** Wird beim Start gezeigt und blendet weich aus – wie der Startbildschirm der bisherigen App. */
export function StartBildschirm({ sichtbar }: { sichtbar: boolean }) {
  return (
    <div className={`start ${sichtbar ? '' : 'start-weg'}`} aria-hidden={!sichtbar}>
      <PieChart className="start-symbol" size={72} strokeWidth={2.2} />
      <h1>Finanzplaner</h1>
      <div className="ladekreis" />
      <p>Wird geladen …</p>
    </div>
  )
}
