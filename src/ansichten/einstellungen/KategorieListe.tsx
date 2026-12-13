/**
 * Abschnitt mit den Kategorien eines Typs (wie `kategorieAbschnitt` in EinstellungenView.swift).
 * Im Bearbeiten-Modus: Pfeile ↑/↓ und Griff ≡ zum Ziehen (Pointer-Events, Maus und Finger).
 * Umsortieren wird weich animiert (FLIP: alte Position merken, neue zeichnen, hinübergleiten).
 */
import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { ChevronDown, ChevronUp, CirclePlus, Lock, Menu } from 'lucide-react'
import { FALLBACK, type Kategorie } from '../../daten/modelle'
import { Sektion, Zeile } from '../../komponenten/Liste'
import { KategorieSymbol } from '../../komponenten/KategorieSymbol'
import { buchungenText } from '../../anwendung/kategorien'

const DAUER = 250   // ms

interface Zug {
  id: string
  index: number
  start: number
  dy: number
  hoehe: number
}

export function KategorieListe({
  titel, kategorien, anzahl, bearbeiten, oeffnen, neu, verschieben, ziehen,
}: {
  titel: string
  kategorien: Kategorie[]
  /** Anzahl Buchungen je Kategorie-Name (dieses Typs) */
  anzahl: (k: Kategorie) => number
  bearbeiten: boolean
  oeffnen: (k: Kategorie) => void
  neu: () => void
  /** eine Position nach oben (-1) / unten (+1) */
  verschieben: (id: string, schritt: number) => void
  /** an Position `ziel` setzen */
  ziehen: (id: string, ziel: number) => void
}) {
  const zeilen = useRef(new Map<string, HTMLDivElement>())
  const vorher = useRef<Map<string, number> | null>(null)
  const [zug, setZug] = useState<Zug | null>(null)

  /** Aktuelle Positionen merken – danach gleiten die Zeilen von dort an ihren neuen Platz */
  function merken() {
    const m = new Map<string, number>()
    zeilen.current.forEach((el, id) => m.set(id, el.getBoundingClientRect().top))
    vorher.current = m
  }

  useLayoutEffect(() => {
    const alt = vorher.current
    if (!alt) return
    vorher.current = null
    zeilen.current.forEach((el, id) => {
      const oben = alt.get(id)
      if (oben === undefined) return
      const delta = oben - el.getBoundingClientRect().top
      if (Math.abs(delta) < 0.5) return
      el.style.transition = 'none'
      el.style.transform = `translateY(${delta}px)`
      void el.offsetHeight   // Startposition zeichnen lassen
      el.style.transition = `transform ${DAUER}ms ease`
      el.style.transform = ''
      window.setTimeout(() => { el.style.transition = '' }, DAUER)
    })
  })

  const ziel = zug ? Math.max(0, Math.min(kategorien.length - 1, zug.index + Math.round(zug.dy / zug.hoehe))) : -1

  function greifen(e: ReactPointerEvent<HTMLElement>, k: Kategorie, index: number) {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const hoehe = zeilen.current.get(k.id)?.offsetHeight ?? 52
    setZug({ id: k.id, index, start: e.clientY, dy: 0, hoehe })
  }

  function bewegen(e: ReactPointerEvent<HTMLElement>) {
    if (!zug) return
    const min = -zug.index * zug.hoehe
    const max = (kategorien.length - 1 - zug.index) * zug.hoehe
    setZug({ ...zug, dy: Math.max(min, Math.min(max, e.clientY - zug.start)) })
  }

  function loslassen() {
    if (!zug) return
    merken()
    setZug(null)
    if (ziel !== zug.index) ziehen(zug.id, ziel)
  }

  function pfeil(id: string, schritt: number) {
    merken()
    verschieben(id, schritt)
  }

  /** Verschiebung einer Zeile während des Ziehens */
  function zugStil(index: number): CSSProperties | undefined {
    if (!zug) return undefined
    if (index === zug.index) return { transform: `translateY(${zug.dy}px)`, transition: 'none', zIndex: 2 }
    let versatz = 0
    if (zug.index < index && index <= ziel) versatz = -zug.hoehe
    else if (ziel <= index && index < zug.index) versatz = zug.hoehe
    return { transform: versatz ? `translateY(${versatz}px)` : undefined, transition: `transform ${DAUER}ms ease` }
  }

  return (
    <Sektion titel={titel}>
      {kategorien.map((k, i) => (
        <div
          key={k.id}
          ref={(el) => { if (el) zeilen.current.set(k.id, el); else zeilen.current.delete(k.id) }}
          className={`zeile einst-kat-zeile${bearbeiten ? ' bearbeiten' : ''}${zug?.id === k.id ? ' gezogen' : ''}`}
          style={zugStil(i)}
        >
          <button type="button" className="einst-kat-haupt" onClick={() => oeffnen(k)}>
            <KategorieSymbol kategorie={k} groesse={34} />
            <span className="abschneiden">{k.name}</span>
            {k.name === FALLBACK && <Lock size={11} strokeWidth={2.6} className="zweit einst-schloss" aria-label="gesperrt" />}
            <span className="wachsen" />
            <span className="zweit klein zahl einst-anzahl">{buchungenText(anzahl(k))}</span>
          </button>
          <div className={`einst-werkzeuge${bearbeiten ? ' sichtbar' : ''}`} inert={!bearbeiten}>
            <button type="button" aria-label="Nach oben" disabled={i === 0} onClick={() => pfeil(k.id, -1)}>
              <ChevronUp size={20} />
            </button>
            <button type="button" aria-label="Nach unten" disabled={i === kategorien.length - 1} onClick={() => pfeil(k.id, 1)}>
              <ChevronDown size={20} />
            </button>
            <span
              className="einst-griff"
              role="button"
              aria-label="Ziehen zum Verschieben"
              onPointerDown={(e) => greifen(e, k, i)}
              onPointerMove={bewegen}
              onPointerUp={loslassen}
              onPointerCancel={loslassen}
            >
              <Menu size={20} />
            </span>
          </div>
        </div>
      ))}
      <Zeile onClick={neu}>
        <span className="einst-hinzufuegen"><CirclePlus size={22} /> Kategorie hinzufügen</span>
      </Zeile>
    </Sektion>
  )
}
