/**
 * Kleines Liniendiagramm für Kontostände: durchgezogen bis heute, gestrichelt für die Prognose.
 * Beschriftung: erster und letzter Monat unten, höchster und niedrigster Wert links.
 */
import { useId } from 'react'
import type { Zeitpunkt } from '../../daten/modelle'
import { achsenText } from '../../logik/jahresWerte'

export interface DiagrammPunkt {
  monat: Zeitpunkt
  stand: number
  /** gestrichelt (Prognose) */
  geschaetzt?: boolean
}

const B = 320, H = 140, LINKS = 46, RECHTS = 8, OBEN = 10, UNTEN = 22

const monatKurz = (t: Zeitpunkt) => new Date(t).toLocaleDateString('de-DE', { month: 'short', year: '2-digit' })

export function VerlaufDiagramm({ punkte, farbe = 'var(--akzent)' }: { punkte: DiagrammPunkt[]; farbe?: string }) {
  const id = useId()
  if (punkte.length < 2) return null
  const werte = punkte.map((p) => p.stand)
  const hoechster = Math.max(...werte), niedrigster = Math.min(...werte)
  let min = niedrigster, max = hoechster
  if (max === min) { min -= 5_000; max += 5_000 }   // gleichbleibend: Linie in der Mitte
  const spanne = max - min
  min -= spanne * 0.05
  max += spanne * 0.08
  const x = (i: number) => LINKS + (i / (punkte.length - 1)) * (B - LINKS - RECHTS)
  const y = (v: number) => OBEN + (1 - (v - min) / (max - min)) * (H - OBEN - UNTEN)

  const echt = punkte.map((p, i) => ({ p, i })).filter(({ p }) => !p.geschaetzt)
  const ersteSchaetzung = punkte.findIndex((p) => p.geschaetzt)
  const geschaetzt = ersteSchaetzung < 0 ? [] : punkte.map((p, i) => ({ p, i })).slice(Math.max(0, ersteSchaetzung - 1))
  const pfad = (liste: { p: DiagrammPunkt; i: number }[]) => liste.map(({ p, i }, n) => `${n === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.stand).toFixed(1)}`).join(' ')
  const flaeche = echt.length > 1
    ? `${pfad(echt)} L${x(echt[echt.length - 1].i).toFixed(1)},${y(Math.max(min, 0)).toFixed(1)} L${x(echt[0].i).toFixed(1)},${y(Math.max(min, 0)).toFixed(1)} Z`
    : ''
  const nullLinie = min < 0 && max > 0

  return (
    <svg className="verlauf-diagramm" viewBox={`0 0 ${B} ${H}`} role="img" aria-label="Verlauf des Kontostands">
      <defs>
        <linearGradient id={`${id}-f`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={farbe} stopOpacity="0.28" />
          <stop offset="1" stopColor={farbe} stopOpacity="0" />
        </linearGradient>
      </defs>
      {(hoechster === niedrigster ? [hoechster] : [hoechster, niedrigster]).map((v, n) => (
        <g key={n}>
          <line x1={LINKS} x2={B - RECHTS} y1={y(v)} y2={y(v)} className="verlauf-gitter" />
          <text x={LINKS - 6} y={y(v) + 3} textAnchor="end" className="verlauf-text">{achsenText(Math.round(v))}</text>
        </g>
      ))}
      {nullLinie && <line x1={LINKS} x2={B - RECHTS} y1={y(0)} y2={y(0)} className="verlauf-null" />}
      {flaeche && <path d={flaeche} fill={`url(#${id}-f)`} />}
      {echt.length > 1 && <path d={pfad(echt)} fill="none" stroke={farbe} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />}
      {geschaetzt.length > 1 && (
        <path d={pfad(geschaetzt)} fill="none" stroke={farbe} strokeWidth="2" strokeDasharray="4 4" strokeLinecap="round" opacity="0.8" />
      )}
      {echt.length > 0 && (
        <circle cx={x(echt[echt.length - 1].i)} cy={y(echt[echt.length - 1].p.stand)} r="3.5" fill={farbe} />
      )}
      <text x={LINKS} y={H - 6} className="verlauf-text">{monatKurz(punkte[0].monat)}</text>
      <text x={B - RECHTS} y={H - 6} textAnchor="end" className="verlauf-text">{monatKurz(punkte[punkte.length - 1].monat)}</text>
    </svg>
  )
}
