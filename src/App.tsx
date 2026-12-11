import { useEffect, useState } from 'react'
import { StartBildschirm } from './komponenten/StartBildschirm'
import { TabLeiste, type Tab } from './komponenten/TabLeiste'
import { UpdateHinweis } from './komponenten/UpdateHinweis'
import { MonatsAnsicht } from './ansichten/MonatsAnsicht'
import { JahresAnsicht } from './ansichten/JahresAnsicht'
import { PlanungsAnsicht } from './ansichten/PlanungsAnsicht'
import { DatenAnsicht } from './ansichten/DatenAnsicht'
import { EinstellungenAnsicht } from './ansichten/EinstellungenAnsicht'
import { DatenAnbieter, useDaten, useWert } from './daten/DatenKontext'
import { planerAusfuehren } from './daten/aktionen'
import { bestandLaden, dauerhaftAnfordern, kategorienSichern, type Bestand } from './daten/speicher'
import { starten as syncStarten, syncEreignisse } from './sync/sync'
import { fallbackSicherstellen, standardKategorien } from './logik/kategorien'

export type Darstellung = 'system' | 'hell' | 'dunkel'

/** Alles vorbereiten, während der Startbildschirm zu sehen ist */
async function vorbereiten(): Promise<Bestand> {
  const beginn = performance.now()
  await dauerhaftAnfordern()                 // Safari soll die Daten nicht von selbst löschen
  let b = await bestandLaden()
  if (b.kategorien.length === 0) {           // allererster Start: Standard-Kategorien
    await kategorienSichern(standardKategorien())
  } else {
    const mitFallback = fallbackSicherstellen(b.kategorien)
    if (mitFallback.length !== b.kategorien.length) await kategorienSichern(mitFallback)
  }
  if ((await planerAusfuehren()) >= 0) b = await bestandLaden()   // fällige Daueraufträge eintragen
  const rest = 800 - (performance.now() - beginn)                 // mindestens kurz zeigen, damit nichts flackert
  if (rest > 0) await new Promise((r) => setTimeout(r, rest))
  return b
}

export default function App() {
  const [start, setStart] = useState<Bestand | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)

  useEffect(() => {
    vorbereiten().then(setStart).catch((e) => setFehler(String(e?.message ?? e)))
  }, [])

  return (
    <>
      <StartBildschirm sichtbar={!start} fehler={fehler} />
      {start && (
        <DatenAnbieter start={start}>
          <Hauptbereich />
        </DatenAnbieter>
      )}
    </>
  )
}

function Hauptbereich() {
  const [tab, setTab] = useState<Tab>('monat')
  const [darstellung] = useWert<Darstellung>('darstellung', 'system')
  const { neuLaden } = useDaten()

  // Hell / Dunkel / System
  useEffect(() => {
    if (darstellung === 'system') delete document.documentElement.dataset.darstellung
    else document.documentElement.dataset.darstellung = darstellung
  }, [darstellung])

  // Zurück in die App (z. B. am nächsten Tag) → fällige Daueraufträge eintragen
  useEffect(() => {
    const sichtbar = async () => {
      if (document.visibilityState !== 'visible') return
      if ((await planerAusfuehren()) > 0) await neuLaden()
    }
    document.addEventListener('visibilitychange', sichtbar)
    return () => document.removeEventListener('visibilitychange', sichtbar)
  }, [neuLaden])

  // Synchronisierung: Auslöser einrichten; übernommene Änderungen sofort anzeigen
  useEffect(() => {
    const neu = () => void neuLaden()
    syncEreignisse.addEventListener('uebernommen', neu)
    void syncStarten()
    return () => syncEreignisse.removeEventListener('uebernommen', neu)
  }, [neuLaden])

  return (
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
  )
}
