/**
 * Gemeinsame Eingaben der Formulare: Betrags-/Zahlenfeld rechts im Feld und Auswahl von Konto bzw. Wertpapier.
 * Vorher waren sie in Konto-, Wertpapier-, Buchungs- und Importformularen jeweils kopiert.
 */
import { betragBereinigen } from '../logik/betrag'
import { Feld } from './Felder'

/** betrag: „1.234,56“ · vorzeichen: Betrag mit führendem Minus · dezimal: Stück, Zinssatz (nur Ziffern, Komma, Punkt) */
export type ZahlArt = 'betrag' | 'vorzeichen' | 'dezimal'

export function zahlBereinigen(roh: string, art: ZahlArt): string {
  if (art === 'dezimal') return roh.replace(/[^0-9,.]/g, '')
  if (art === 'vorzeichen') return (/^\s*[-−]/.test(roh) ? '-' : '') + betragBereinigen(roh)
  return betragBereinigen(roh)
}

/** Zahl rechtsbündig mit Einheit dahinter (€, %) und auf Wunsch rotem Minus davor */
export function BetragFeld({ wert, setzen, label, art = 'betrag', einheit = '€', minus = false, placeholder, autoFocus }: {
  wert: string
  setzen: (text: string) => void
  /** Name für Bildschirmleser (aria-label) */
  label: string
  art?: ZahlArt
  /** null = keine Einheit */
  einheit?: string | null
  minus?: boolean
  placeholder?: string
  autoFocus?: boolean
}) {
  return (
    <span className="betrag-feld">
      {minus && <span className="rot">−</span>}
      <input
        className="zahl betrag-feld-eingabe" inputMode="decimal" aria-label={label} placeholder={placeholder} autoFocus={autoFocus}
        value={wert} onChange={(e) => setzen(zahlBereinigen(e.target.value, art))}
      />
      {einheit && <span className="zweit">{einheit}</span>}
    </span>
  )
}

/** Auswahl eines Kontos (z. B. „Von“, „Nach“, „Konto“) */
export function KontoWahl({ titel, label, wert, setzen, konten }: {
  titel: string
  label: string
  wert: string
  setzen: (kennung: string) => void
  konten: readonly { kennung: string; name: string }[]
}) {
  return (
    <Feld titel={titel}>
      <select value={wert} aria-label={label} onChange={(e) => setzen(e.target.value)}>
        {konten.map((k) => <option key={k.kennung} value={k.kennung}>{k.name}</option>)}
      </select>
    </Feld>
  )
}

/** Auswahl eines Wertpapiers; leere Wahl = keine Zuordnung */
export function WertpapierWahl({ papiere, wert, setzen, leer = 'Ohne Zuordnung' }: {
  papiere: readonly { kennung: string; name: string }[]
  wert: string | null
  setzen: (w: string | null) => void
  leer?: string
}) {
  return (
    <Feld titel="Wertpapier">
      <select value={wert ?? ''} aria-label="Wertpapier" onChange={(e) => setzen(e.target.value || null)}>
        <option value="">{leer}</option>
        {papiere.map((w) => <option key={w.kennung} value={w.kennung}>{w.name}</option>)}
      </select>
    </Feld>
  )
}
