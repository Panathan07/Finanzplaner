import type { ReactNode } from 'react'

/** Zeile mit Beschriftung links und Inhalt rechts (wie LabeledContent) */
export function Feld({ titel, children }: { titel: ReactNode; children: ReactNode }) {
  return (
    <label className="zeile feld">
      <span className="feld-titel">{titel}</span>
      <span className="feld-wert">{children}</span>
    </label>
  )
}

/** Segmentierte Auswahl (Picker .segmented) */
export function Segmente<T extends string>({ werte, wert, setzen, titel }: {
  werte: readonly T[]
  wert: T
  setzen: (w: T) => void
  titel?: (w: T) => string
}) {
  return (
    <div className="segmente" role="radiogroup">
      {werte.map((w) => (
        <button key={w} role="radio" aria-checked={w === wert} className={w === wert ? 'aktiv' : ''} onClick={() => setzen(w)} type="button">
          {titel ? titel(w) : w}
        </button>
      ))}
    </div>
  )
}

/** Ein/Aus-Schalter (Toggle) */
export function Schalter({ titel, an, setzen }: { titel: ReactNode; an: boolean; setzen: (an: boolean) => void }) {
  return (
    <label className="zeile feld">
      <span className="feld-titel">{titel}</span>
      <input type="checkbox" role="switch" className="schalter" checked={an} onChange={(e) => setzen(e.target.checked)} />
    </label>
  )
}

/** Knopf über die ganze Zeilenbreite (z. B. roter „Löschen“-Knopf) */
export function ZeilenKnopf({ children, onClick, art = 'normal', deaktiviert }: {
  children: ReactNode
  onClick: () => void
  art?: 'normal' | 'rot' | 'rot-voll'
  deaktiviert?: boolean
}) {
  return (
    <button className={`zeile zeile-knopf zeilen-knopf ${art}`} onClick={onClick} disabled={deaktiviert} type="button">
      {children}
    </button>
  )
}
