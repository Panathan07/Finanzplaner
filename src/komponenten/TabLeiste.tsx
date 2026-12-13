import { Calendar, BarChart3, CalendarClock, Table2, Settings, Wallet } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export type Tab = 'monat' | 'jahr' | 'vermoegen' | 'planung' | 'daten' | 'einstellungen'

const tabs: { id: Tab; titel: string; symbol: LucideIcon }[] = [
  { id: 'monat', titel: 'Monat', symbol: Calendar },
  { id: 'jahr', titel: 'Jahr', symbol: BarChart3 },
  { id: 'vermoegen', titel: 'Vermögen', symbol: Wallet },
  { id: 'planung', titel: 'Planung', symbol: CalendarClock },
  { id: 'daten', titel: 'Daten', symbol: Table2 },
  { id: 'einstellungen', titel: 'Einstellungen', symbol: Settings },
]

/** Tab-Leiste unten wie in der iPhone-App (auf breiten Bildschirmen ebenfalls unten, mittig). */
export function TabLeiste({ aktiv, waehlen }: { aktiv: Tab; waehlen: (t: Tab) => void }) {
  return (
    <nav className="tableiste" aria-label="Bereiche">
      {tabs.map(({ id, titel, symbol: Symbol }) => (
        <button
          key={id}
          className={`tab ${aktiv === id ? 'tab-aktiv' : ''}`}
          aria-current={aktiv === id ? 'page' : undefined}
          onClick={() => waehlen(id)}
        >
          <Symbol size={24} strokeWidth={aktiv === id ? 2.4 : 1.8} />
          <span>{titel}</span>
        </button>
      ))}
    </nav>
  )
}
