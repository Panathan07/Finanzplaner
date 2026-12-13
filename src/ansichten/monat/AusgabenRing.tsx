import { ChartPie } from 'lucide-react'
import { useDaten } from '../../daten/DatenKontext'
import type { Buchung } from '../../daten/modelle'
import type { Cent } from '../../logik/geld'
import { findeKategorie } from '../../komponenten/KategorieSymbol'
import { kategorieSummen, prozent } from '../../logik/monatHilfen'
import './monat.css'

const GRAU = '#8E8E93'
/** Innenradius im Verhältnis zum Außenradius (wie `innerRadius: .ratio(0.68)`) */
const INNEN = 0.68
/** Lücke zwischen den Stücken in Grad (wie `angularInset: 1.5` auf jeder Seite) */
const LUECKE = 3

/**
 * Kleines Ringdiagramm der Ausgaben nach Kategorie (SVG). In der Mitte: wie viel Prozent der Einnahmen
 * ausgegeben wurden (rot über 100 %), ohne Einnahmen ein Diagramm-Symbol.
 */
export function AusgabenRing({ ausgaben, einnahmen, groesse = 120 }: { ausgaben: readonly Buchung[]; einnahmen: Cent; groesse?: number }) {
  const { bestand } = useDaten()
  const summen = kategorieSummen(ausgaben)
  const gesamt = summen.reduce((s, x) => s + x.betrag, 0)
  const quote = einnahmen > 0 ? gesamt / einnahmen : null

  const aussen = 50
  const breite = aussen * (1 - INNEN)
  const r = aussen - breite / 2
  const umfang = 2 * Math.PI * r

  let winkel = 0
  const stuecke = gesamt > 0
    ? summen.map((s) => {
        const anteil = (s.betrag / gesamt) * 360
        const luecke = summen.length > 1 ? Math.min(LUECKE, anteil * 0.5) : 0
        const start = winkel + luecke / 2
        winkel += anteil
        const laenge = ((anteil - luecke) / 360) * umfang
        return {
          kategorie: s.kategorie,
          farbe: findeKategorie(bestand.kategorien, s.kategorie, 'Ausgabe')?.farbe ?? GRAU,
          dash: `${Math.max(laenge, 0.01)} ${umfang}`,
          offset: -(start / 360) * umfang,
        }
      })
    : []

  return (
    <div className="ring" style={{ width: groesse, height: groesse }}>
      <svg viewBox="0 0 100 100" width={groesse} height={groesse} role="img" aria-label="Ausgaben nach Kategorie">
        <g transform="rotate(-90 50 50)">
          {stuecke.length === 0 ? (
            <circle cx={50} cy={50} r={r} fill="none" stroke="var(--trenner)" strokeWidth={breite} />
          ) : (
            stuecke.map((s) => (
              <circle
                key={s.kategorie}
                className="ring-stueck"
                cx={50} cy={50} r={r} fill="none"
                stroke={s.farbe} strokeWidth={breite}
                strokeDasharray={s.dash} strokeDashoffset={s.offset}
              >
                <title>{s.kategorie}</title>
              </circle>
            ))
          )}
        </g>
      </svg>
      <div className="ring-mitte" style={{ width: groesse * 0.6 }}>
        {quote !== null ? (
          <>
            <span className={`ring-quote zahl ${quote > 1 ? 'rot' : ''}`}>{prozent(quote)}</span>
            <span className="ring-text zweit">ausgegeben</span>
          </>
        ) : (
          <ChartPie size={Math.round(groesse * 0.2)} className="zweit" />
        )}
      </div>
    </div>
  )
}
