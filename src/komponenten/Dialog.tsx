import { useEffect, useRef } from 'react'
import { useScrollSperre } from './scrollSperre'

export interface DialogKnopf {
  text: string
  ausfuehren: () => void
  /** rot (Löschen) */
  destruktiv?: boolean
}

/** Rückfrage wie `.alert`/`.confirmationDialog` – Knöpfe plus „Abbrechen“ */
export function Dialog({
  titel, text, knoepfe, schliessen, abbrechenText = 'Abbrechen',
}: {
  titel: string
  text?: string
  knoepfe: DialogKnopf[]
  schliessen: () => void
  abbrechenText?: string | null
}) {
  const rahmen = useRef<HTMLDivElement>(null)
  useScrollSperre(rahmen)
  useEffect(() => {
    const taste = (e: KeyboardEvent) => { if (e.key === 'Escape') schliessen() }
    window.addEventListener('keydown', taste)
    return () => window.removeEventListener('keydown', taste)
  }, [schliessen])

  return (
    <div className="dialog-hintergrund" ref={rahmen} onClick={schliessen}>
      <div className="dialog" role="alertdialog" aria-label={titel} onClick={(e) => e.stopPropagation()}>
        <div className="dialog-text">
          <h3>{titel}</h3>
          {text && <p>{text}</p>}
        </div>
        <div className="dialog-knoepfe">
          {knoepfe.map((k) => (
            <button key={k.text} className={k.destruktiv ? 'rot' : 'fett'} onClick={() => { schliessen(); k.ausfuehren() }}>
              {k.text}
            </button>
          ))}
          {abbrechenText && <button onClick={schliessen}>{abbrechenText}</button>}
        </div>
      </div>
    </div>
  )
}
