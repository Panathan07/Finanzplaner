import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { StartBildschirm } from './komponenten/StartBildschirm'
import { TabLeiste, type Tab } from './komponenten/TabLeiste'
import { UpdateHinweis } from './komponenten/UpdateHinweis'
import { Fehlergrenze } from './komponenten/Fehlergrenze'
import { Meldung } from './komponenten/Meldung'
import { RueckgaengigHinweis } from './komponenten/RueckgaengigHinweis'
import { MonatsAnsicht } from './ansichten/MonatsAnsicht'
import { JahresAnsicht } from './ansichten/JahresAnsicht'
import { PlanungsAnsicht } from './ansichten/PlanungsAnsicht'
import { VermoegenAnsicht } from './ansichten/VermoegenAnsicht'
import { DatenAnsicht } from './ansichten/DatenAnsicht'
import { EinstellungenAnsicht } from './ansichten/EinstellungenAnsicht'
import { DatenAnbieter, useWert } from './daten/DatenKontext'
import { neuLaden } from './daten/store'
import { planerAusfuehren } from './daten/aktionen'
import { bestandErsetzen, bestandLaden, dauerhaftAnfordern, kategorienSichern, type Bestand } from './daten/speicher'
import { DEMO } from './daten/demo'
import { demoBestand } from './anwendung/demo'
import { DemoBand } from './komponenten/DemoBand'
import { abgleichen, starten as syncStarten } from './sync/sync'
import { sicherungStarten } from './daten/sicherung'
import { TabSeiten } from './komponenten/TabSeiten'
import { fallbackSicherstellen, standardKategorien } from './logik/kategorien'
import { symboleLaden } from './logik/symbolLader'

export type Darstellung = 'system' | 'hell' | 'dunkel'

/** Alles vorbereiten, während der Startbildschirm zu sehen ist */
async function vorbereiten(): Promise<Bestand> {
  const beginn = performance.now()
  const symbole = symboleLaden()             // alle Symbole (eine Datei) parallel laden
  await dauerhaftAnfordern()                 // Safari soll die Daten nicht von selbst löschen
  let b = await bestandLaden()
  if (DEMO && b.kategorien.length === 0) {   // Demo-Modus, erster Start: erfundene Daten
    await bestandErsetzen(demoBestand())
    b = await bestandLaden()
  }
  if (b.kategorien.length === 0) {           // allererster Start: Standard-Kategorien
    await kategorienSichern(standardKategorien())
  } else {
    const mitFallback = fallbackSicherstellen(b.kategorien)
    if (mitFallback.length !== b.kategorien.length) await kategorienSichern(mitFallback)
  }
  if ((await planerAusfuehren()) >= 0) b = await bestandLaden()   // fällige Daueraufträge eintragen
  await symbole.catch(() => undefined)    // ohne Netz und ohne Zwischenspeicher: Symbole erscheinen später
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
      {DEMO && <DemoBand />}
      {start && (
        <DatenAnbieter start={start}>
          <Hauptbereich />
        </DatenAnbieter>
      )}
    </>
  )
}

const TABS: readonly Tab[] = ['monat', 'jahr', 'vermoegen', 'planung', 'daten', 'einstellungen']

/**
 * Die Seiten werden genau einmal als Elemente erzeugt: Wechselt beim Wischen der aktive Tab,
 * zeichnet React sie nicht neu (sonst ruckelt das Wischen und Animationen starten erneut).
 */
const SEITEN: Record<Tab, ReactNode> = {
  monat: <main className="inhalt"><Fehlergrenze><MonatsAnsicht /></Fehlergrenze></main>,
  jahr: <main className="inhalt"><Fehlergrenze><JahresAnsicht /></Fehlergrenze></main>,
  vermoegen: <main className="inhalt"><Fehlergrenze><VermoegenAnsicht /></Fehlergrenze></main>,
  planung: <main className="inhalt"><Fehlergrenze><PlanungsAnsicht /></Fehlergrenze></main>,
  daten: <main className="inhalt"><Fehlergrenze><DatenAnsicht /></Fehlergrenze></main>,
  einstellungen: <main className="inhalt"><Fehlergrenze><EinstellungenAnsicht /></Fehlergrenze></main>,
}

function Hauptbereich() {
  const [tab, setTab] = useState<Tab>('monat')
  const [darstellung] = useWert<Darstellung>('darstellung', 'system')

  // Hell / Dunkel / System
  useEffect(() => {
    if (darstellung === 'system') delete document.documentElement.dataset.darstellung
    else document.documentElement.dataset.darstellung = darstellung
  }, [darstellung])

  // Zurück in die App (z. B. am nächsten Tag) → fällige Daueraufträge eintragen
  useEffect(() => {
    const sichtbar = async () => {
      if (document.visibilityState !== 'visible') return
      await planerAusfuehren()   // zeigt Eingetragenes selbst an
    }
    document.addEventListener('visibilitychange', sichtbar)
    return () => document.removeEventListener('visibilitychange', sichtbar)
  }, [])

  // Synchronisierung und Sicherung: Auslöser einrichten (Sync zeigt Übernommenes selbst an)
  useEffect(() => {
    void syncStarten()
    sicherungStarten()
  }, [])

  // Zum Aktualisieren ziehen: abgleichen (falls eingeschaltet), fällige Termine eintragen, neu laden, nach Update schauen
  const aktualisieren = useCallback(async () => {
    await abgleichen()
    await planerAusfuehren()
    await neuLaden()
    void navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => undefined)
  }, [])

  // Erneutes Tippen auf den offenen Tab → nach oben
  const waehlen = useCallback((t: Tab) => {
    if (t === tab) document.querySelector<HTMLElement>('.seite:not([inert])')?.scrollTo({ top: 0, behavior: 'smooth' })
    else setTab(t)
  }, [tab])

  return (
    <div className="app einblenden">
      {/* Deckende Fläche unter der Statusleiste: fest am Fenster, damit iOS sie als Kopf erkennt
          und dort nichts weichzeichnet */}
      <div className="statusleiste" aria-hidden />
      <TabSeiten
        tabs={TABS}
        aktiv={tab}
        setzen={setTab}
        aktualisieren={aktualisieren}
        seite={(t) => SEITEN[t]}
      />
      <TabLeiste aktiv={tab} waehlen={waehlen} />
      <UpdateHinweis />
      <RueckgaengigHinweis />
      <Meldung />
    </div>
  )
}
