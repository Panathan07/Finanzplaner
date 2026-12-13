/**
 * Balkendiagramm Einnahmen / Ausgaben je Monat (wie das Chart in JahresView.swift):
 * zwei Balken nebeneinander pro Monat, Werteachse rechts, Legende darunter.
 */
import { useLayoutEffect, useRef, useState } from 'react'
import { achsenText, achsenWerte, type MonatsWert } from '../../logik/jahresWerte'
import { euro } from '../../logik/geld'

const HOEHE = 220
const OBEN = 8
const UNTEN = 22          // Platz für die Monatsbuchstaben
const RECHTS_MIN = 44     // Platz für die Achsenbeschriftung

export function JahresDiagramm({ werte }: { werte: MonatsWert[] }) {
  const rahmen = useRef<HTMLDivElement>(null)
  const [breite, setBreite] = useState(320)

  useLayoutEffect(() => {
    const el = rahmen.current
    if (!el) return
    setBreite(el.clientWidth)
    const beobachter = new ResizeObserver(([e]) => setBreite(e.contentRect.width))
    beobachter.observe(el)
    return () => beobachter.disconnect()
  }, [])

  const maximum = Math.max(0, ...werte.map((w) => Math.max(w.einnahmen, w.ausgaben)))
  const achse = achsenWerte(maximum)
  const oberstes = achse[achse.length - 1]
  const texte = achse.map(achsenText)
  const rechts = Math.max(RECHTS_MIN, Math.max(...texte.map((t) => t.length)) * 6.2 + 8)
  const flaeche = Math.max(breite - rechts, 60)
  const spalte = flaeche / 12
  const balken = Math.max(Math.min(spalte * 0.34, 14), 2)
  const innenHoehe = HOEHE - OBEN - UNTEN
  const y = (cent: number) => OBEN + innenHoehe * (1 - cent / oberstes)
  const monatsBuchstabe = (t: number) => new Date(t).toLocaleDateString('de-DE', { month: 'narrow' })
  const monatsName = (t: number) => new Date(t).toLocaleDateString('de-DE', { month: 'long' })

  return (
    <div className="jahr-diagramm" ref={rahmen}>
      <svg width={breite} height={HOEHE} role="img" aria-label="Einnahmen und Ausgaben je Monat">
        {achse.map((wert, i) => (
          <g key={wert}>
            <line className="jahr-gitter" x1={0} x2={flaeche} y1={y(wert)} y2={y(wert)} />
            <text className="jahr-achse" x={flaeche + 6} y={y(wert)} dy="0.35em">{texte[i]}</text>
          </g>
        ))}
        {werte.map((w, i) => {
          const mitte = spalte * i + spalte / 2
          return (
            <g key={w.monat}>
              <title>{`${monatsName(w.monat)}: Einnahmen ${euro(w.einnahmen)}, Ausgaben ${euro(w.ausgaben)}`}</title>
              <rect className="jahr-balken gruen-fuellung" x={mitte - balken - 1} width={balken}
                y={y(w.einnahmen)} height={Math.max(y(0) - y(w.einnahmen), 0)} rx={Math.min(3, balken / 2)} />
              <rect className="jahr-balken rot-fuellung" x={mitte + 1} width={balken}
                y={y(w.ausgaben)} height={Math.max(y(0) - y(w.ausgaben), 0)} rx={Math.min(3, balken / 2)} />
              <text className="jahr-achse" x={mitte} y={HOEHE - 6} textAnchor="middle">{monatsBuchstabe(w.monat)}</text>
            </g>
          )
        })}
      </svg>
      <div className="jahr-legende">
        <span><i className="gruen-punkt" /> Einnahmen</span>
        <span><i className="rot-punkt" /> Ausgaben</span>
      </div>
    </div>
  )
}
