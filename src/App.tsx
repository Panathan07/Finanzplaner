import { useEffect, useState } from 'react'
import { StartBildschirm } from './komponenten/StartBildschirm'
import { TabLeiste, type Tab } from './komponenten/TabLeiste'
import { UpdateHinweis } from './komponenten/UpdateHinweis'
import { MonatsAnsicht } from './ansichten/MonatsAnsicht'
import { JahresAnsicht } from './ansichten/JahresAnsicht'
import { PlanungsAnsicht } from './ansichten/PlanungsAnsicht'
import { DatenAnsicht } from './ansichten/DatenAnsicht'
import { EinstellungenAnsicht } from './ansichten/EinstellungenAnsicht'

export default function App() {
  const [bereit, setBereit] = useState(false)
  const [tab, setTab] = useState<Tab>('monat')

  // Startbildschirm kurz zeigen, während die Daten geladen werden (später: IndexedDB öffnen)
  useEffect(() => {
    const beginn = performance.now()
    const vorbereiten = async () => {
      // Dauerhaften Speicher anfordern – Safari löscht die Daten dann nicht von selbst
      await navigator.storage?.persist?.().catch(() => false)
      const rest = 800 - (performance.now() - beginn)
      if (rest > 0) await new Promise((r) => setTimeout(r, rest))
      setBereit(true)
    }
    void vorbereiten()
  }, [])

  return (
    <>
      <StartBildschirm sichtbar={!bereit} />
      {bereit && (
        <div className="app einblenden">
          <main className="inhalt" key={tab}>
            {tab === 'monat' && <MonatsAnsicht />}
            {tab === 'jahr' && <JahresAnsicht />}
            {tab === 'planung' && <PlanungsAnsicht />}
            {tab === 'daten' && <DatenAnsicht />}
            {tab === 'einstellungen' && <EinstellungenAnsicht />}
          </main>
          <TabLeiste aktiv={tab} waehlen={setTab} />
          <UpdateHinweis />
        </div>
      )}
    </>
  )
}
