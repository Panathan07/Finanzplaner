import { useEffect, useRef, useState } from 'react'
import { ChevronRight, FileDown, FileUp, HardDriveDownload } from 'lucide-react'
import { Kopf, Sektion, Zeile } from '../../komponenten/Liste'
import { Feld } from '../../komponenten/Felder'
import { Dialog } from '../../komponenten/Dialog'
import { LadeAnzeige, zeichnenLassen } from '../../komponenten/LadeAnzeige'
import { useDaten } from '../../daten/DatenKontext'
import { planerAusfuehren } from '../../daten/aktionen'
import type { Bestand } from '../../daten/modelle'
import {
  dateiInhalt, dateiLesen, dateiNameFuer, GRUND_TEXT, sichern, sicherungAenderungen, sicherungenLesen, sicherungLaden,
  wiederherstellen, type SicherungInfo, type WiederherstellenArt,
} from '../../daten/sicherung'
import { useSyncStatus } from '../../sync/sync'
import { zeitText } from '../sync/SyncAnsicht'
import { weitergeben } from './teilen'

const JSON_TYP = 'application/json'
const datumLang = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

function fehlerMeldung(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

function mehrzahl(n: number, eins: string, viele: string): string {
  return `${n} ${n === 1 ? eins : viele}`
}

/** Alle Sicherungen (neueste zuerst); null = wird noch gelesen */
export function useSicherungen(): SicherungInfo[] | null {
  const [liste, setListe] = useState<SicherungInfo[] | null>(null)
  useEffect(() => {
    let aktiv = true
    const lesen = () => { void sicherungenLesen().then((l) => { if (aktiv) setListe(l) }) }
    lesen()
    sicherungAenderungen.addEventListener('geaendert', lesen)
    return () => { aktiv = false; sicherungAenderungen.removeEventListener('geaendert', lesen) }
  }, [])
  return liste
}

/** Zur Rückfrage gewählte Quelle – Daten schon geladen, damit „Als Datei sichern“ sofort teilen darf */
interface Auswahl {
  titel: string
  bestand: Bestand
  datum: number
  /** aus einer Datei (dann kein „Als Datei sichern“) */
  ausDatei: boolean
}

export function SicherungAnsicht({ zurueck }: { zurueck: () => void }) {
  const { bestand, bestandErsetzen, neuLaden, rueckgaengigAnbieten } = useDaten()
  const sync = useSyncStatus()
  const liste = useSicherungen()
  const [auswahl, setAuswahl] = useState<Auswahl | null>(null)
  const [ladeText, setLadeText] = useState<string | null>(null)
  const [meldung, setMeldung] = useState<string | null>(null)
  const [, setTakt] = useState(0)
  const dateiFeld = useRef<HTMLInputElement>(null)

  // „vor 3 Minuten“ aktuell halten
  useEffect(() => {
    const t = setInterval(() => setTakt((n) => n + 1), 30_000)
    return () => clearInterval(t)
  }, [])

  const letzte = liste?.[0] ?? null

  async function jetztSichern() {
    setMeldung(null)
    setLadeText('Wird gesichert …')
    await zeichnenLassen()
    try {
      await sichern('manuell', { erzwingen: true })
      setMeldung('Gesichert.')
    } catch (e) {
      setMeldung(`Sichern fehlgeschlagen: ${fehlerMeldung(e)}`)
    } finally {
      setLadeText(null)
    }
  }

  async function oeffnen(s: SicherungInfo) {
    setMeldung(null)
    const b = await sicherungLaden(s.id)
    if (!b) { setMeldung('Diese Sicherung gibt es nicht mehr.'); return }
    setAuswahl({ titel: `Sicherung vom ${datumLang.format(s.datum)}`, bestand: b, datum: s.datum, ausDatei: false })
  }

  /** Ohne Wartezeit aufrufen: Das Teilen-Menü darf nur direkt nach dem Tippen geöffnet werden */
  async function alsDatei(b: Bestand, datum: number) {
    setMeldung(null)
    try {
      const name = dateiNameFuer(datum)
      const e = await weitergeben(dateiInhalt(b, datum), name, 'Finanzplaner-Sicherung', JSON_TYP)
      if (e === 'geladen') setMeldung(`Gespeichert: ${name}`)
      else if (e === 'geteilt') setMeldung('Sicherungsdatei weitergegeben.')
    } catch (e) {
      setMeldung(`Speichern fehlgeschlagen: ${fehlerMeldung(e)}`)
    }
  }

  async function dateiGewaehlt(datei: File) {
    setMeldung(null)
    try {
      const d = dateiLesen(await datei.text())
      const datum = d.datum ?? datei.lastModified
      setAuswahl({ titel: `Sicherung aus „${datei.name}“`, bestand: d.bestand, datum, ausDatei: true })
    } catch (e) {
      setMeldung(fehlerMeldung(e))
    }
  }

  async function ausfuehren(quelle: Bestand, art: WiederherstellenArt) {
    setLadeText('Wird wiederhergestellt …')
    await zeichnenLassen()
    try {
      const vorher = bestand
      const e = await wiederherstellen(quelle, art, (b) => bestandErsetzen(b, 'Wiederherstellen'))
      if (e.anzahl > 0 && (await planerAusfuehren()) > 0) await neuLaden()
      if (e.anzahl > 0) rueckgaengigAnbieten('Wiederhergestellt', vorher)
      setMeldung(e.meldung)
    } catch (e) {
      setMeldung(`Wiederherstellen fehlgeschlagen: ${fehlerMeldung(e)}`)
    } finally {
      setLadeText(null)
    }
  }

  const gesperrt = sync.beschaeftigt

  return (
    <div className="daten">
      <Kopf titel="Lokale Sicherung" zurueck={{ text: 'Daten', ausfuehren: zurueck }} />

      <Sektion fuss="Einmal am Tag sichert die App alle Daten auf diesem Gerät – nur wenn sich etwas geändert hat. Zusätzlich vor jedem Abgleich, der Daten überschreibt, vor einem Import und vor dem Wiederherstellen. Ältere Sicherungen werden ausgedünnt (eine pro Tag, Woche, Monat – bis zu einem Jahr).">
        <Feld titel="Letzte Sicherung">
          <span className="zahl">{liste === null ? '…' : zeitText(letzte?.datum ?? null)}</span>
        </Feld>
        <Zeile onClick={() => void jetztSichern()}>
          <span className="daten-aktion"><HardDriveDownload size={20} /> Jetzt sichern</span>
        </Zeile>
      </Sektion>

      {liste && liste.length > 0 && (
        <Sektion titel="Sicherungen" fuss="Antippen, um eine Sicherung wiederherzustellen oder als Datei zu speichern.">
          {liste.map((s) => (
            <Zeile key={s.id} onClick={gesperrt ? undefined : () => void oeffnen(s)}>
              <span className="sicherung-text">
                <span>{datumLang.format(s.datum)}</span>
                <span className="sicherung-unter">
                  {GRUND_TEXT[s.grund]} · {mehrzahl(s.buchungen, 'Buchung', 'Buchungen')}
                  {s.auftraege > 0 && ` · ${mehrzahl(s.auftraege, 'Dauerauftrag', 'Daueraufträge')}`}
                </span>
              </span>
              <ChevronRight size={18} className="daten-pfeil" />
            </Zeile>
          ))}
        </Sektion>
      )}

      <Sektion
        titel="Datei"
        fuss="Die Sicherungen oben liegen nur in dieser App auf diesem Gerät – wird die App vom Home-Bildschirm gelöscht oder die Website-Daten entfernt, sind sie weg. Für eine Kopie außerhalb ab und zu als Datei sichern (z. B. in iCloud Drive)."
      >
        <Zeile onClick={() => void alsDatei(bestand, Date.now())}>
          <span className="daten-aktion"><FileDown size={20} /> Aktuellen Stand als Datei sichern</span>
        </Zeile>
        <Zeile onClick={gesperrt ? undefined : () => dateiFeld.current?.click()}>
          <span className={`daten-aktion ${gesperrt ? 'daten-aus' : ''}`}><FileUp size={20} /> Aus Datei wiederherstellen …</span>
        </Zeile>
      </Sektion>
      <input
        ref={dateiFeld}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(ev) => {
          const f = ev.target.files?.[0]
          ev.target.value = ''
          if (f) void dateiGewaehlt(f)
        }}
      />

      {meldung && (
        <div className="einblenden">
          <Sektion titel="Letzte Aktion">
            <div className="zeile klein zweit meldung">{meldung}</div>
          </Sektion>
        </div>
      )}

      {auswahl && (
        <Dialog
          titel={auswahl.titel}
          text={
            `${mehrzahl(auswahl.bestand.buchungen.length, 'Buchung', 'Buchungen')}, `
            + `${mehrzahl(auswahl.bestand.auftraege.length, 'Dauerauftrag', 'Daueraufträge')}, `
            + `${mehrzahl(auswahl.bestand.kategorien.length, 'Kategorie', 'Kategorien')}.`
            + '\n\n„Fehlendes zurückholen“ ergänzt nur, was heute fehlt – nichts wird gelöscht oder verdoppelt.'
            + '\n„Stand von damals übernehmen“ setzt alles auf diese Sicherung zurück; später Hinzugekommenes fällt weg.'
            + '\n\nDer aktuelle Stand wird vorher gesichert.'
          }
          knoepfe={[
            { text: 'Fehlendes zurückholen', ausfuehren: () => void ausfuehren(auswahl.bestand, 'zusammenfuehren') },
            { text: 'Stand von damals übernehmen', destruktiv: true, ausfuehren: () => void ausfuehren(auswahl.bestand, 'ersetzen') },
            ...(auswahl.ausDatei ? [] : [{ text: 'Als Datei sichern', ausfuehren: () => void alsDatei(auswahl.bestand, auswahl.datum) }]),
          ]}
          schliessen={() => setAuswahl(null)}
        />
      )}

      <LadeAnzeige text={ladeText} />
    </div>
  )
}

