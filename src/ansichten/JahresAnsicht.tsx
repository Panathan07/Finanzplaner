/**
 * Tab „Jahr“ – Port von `JahresView` (JahresView.swift):
 * Jahr wählen, Diagramm Einnahmen/Ausgaben je Monat, Jahressumme und Liste der Monate mit Buchungen.
 */
import { useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useDaten } from '../daten/DatenKontext'
import { euro } from '../logik/geld'
import { Kopf, Sektion } from '../komponenten/Liste'
import { EIGENES_WISCHEN, useSeitlichWischen } from '../komponenten/seitlichWischen'
import { JahresDiagramm } from './jahr/JahresDiagramm'
import { monatsWerte } from './jahr/jahresWerte'
import './jahr/jahr.css'

export function JahresAnsicht() {
  const { bestand } = useDaten()
  const [jahr, setJahr] = useState(() => new Date().getFullYear())
  const [richtung, setRichtung] = useState<'vor' | 'zurueck' | null>(null)

  const werte = useMemo(() => monatsWerte(bestand.buchungen, jahr), [bestand.buchungen, jahr])
  const summeEin = werte.reduce((s, w) => s + w.einnahmen, 0)
  const summeAus = werte.reduce((s, w) => s + w.ausgaben, 0)
  const saldo = summeEin - summeAus
  const mitDaten = werte.filter((w) => w.anzahl > 0)

  const wechseln = (schritt: number) => {
    setRichtung(schritt > 0 ? 'vor' : 'zurueck')
    setJahr((j) => j + schritt)
  }
  // Seitlich wischen auf dem Diagramm wechselt das Jahr, nicht den Tab
  const diagramm = useRef<HTMLDivElement>(null)
  useSeitlichWischen(diagramm, wechseln)

  const wechsel = richtung ? `jahr-wechsel-${richtung}` : ''

  return (
    <>
      <Kopf titel="Jahresübersicht" />

      <div ref={diagramm} className="jahr-wischbereich" {...{ [EIGENES_WISCHEN]: '' }}>
      <Sektion>
        <div className="zeile jahr-auswahl">
          <button className="jahr-pfeil" onClick={() => wechseln(-1)} aria-label="Vorheriges Jahr">
            <ChevronLeft size={22} />
          </button>
          <span className="jahr-zahl" key={jahr}>{jahr}</span>
          <button className="jahr-pfeil" onClick={() => wechseln(1)} aria-label="Nächstes Jahr">
            <ChevronRight size={22} />
          </button>
        </div>
        <div className="zeile jahr-diagramm-zeile">
          <JahresDiagramm werte={werte} />
        </div>
      </Sektion>
      </div>

      <div className={wechsel} key={jahr}>
        <Sektion titel={`Summe ${jahr}`}>
          <div className="zeile feld">
            <span className="feld-titel">Einnahmen</span>
            <span className="feld-wert zahl">{euro(summeEin)}</span>
          </div>
          <div className="zeile feld">
            <span className="feld-titel">Ausgaben</span>
            <span className="feld-wert zahl">{euro(summeAus)}</span>
          </div>
          <div className="zeile feld">
            <span className="feld-titel">Saldo</span>
            <span className={`feld-wert zahl fett ${saldo >= 0 ? 'gruen' : 'rot'}`}>{euro(saldo)}</span>
          </div>
        </Sektion>

        <Sektion titel="Monate">
          {mitDaten.length === 0 && <div className="zeile zweit">Keine Buchungen in diesem Jahr.</div>}
          {mitDaten.map((w) => (
            <div className="zeile" key={w.monat}>
              <span className="wachsen jahr-monat">
                <span>{new Date(w.monat).toLocaleDateString('de-DE', { month: 'long' })}</span>
                <span className="klein zweit zahl">+{euro(w.einnahmen)}  /  −{euro(w.ausgaben)}</span>
              </span>
              <span className={`zahl ${w.saldo >= 0 ? 'gruen' : 'rot'}`}>{euro(w.saldo)}</span>
            </div>
          ))}
        </Sektion>
      </div>
    </>
  )
}
