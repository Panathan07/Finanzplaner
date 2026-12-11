/**
 * Listenzeile mit Kontextmenü (lange drücken / Rechtsklick) und optional „Wischen zum Löschen“
 * (nur wo kein Tab-Wechsel per Wischen stört, z. B. in Blättern),
 * wie `.onDelete` und `.contextMenu` in SwiftUI.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Trash } from 'lucide-react'
import './monat.css'
import { useScrollSperre } from '../../komponenten/scrollSperre'

export interface MenuePunkt {
  text: string
  symbol?: ReactNode
  ausfuehren: () => void
  destruktiv?: boolean
  /** dicker Trennstrich davor (neue Gruppe im Menü) */
  trenner?: boolean
}

const KNOPF_BREITE = 84
const LANG_DRUECKEN_MS = 500

export function Wischzeile({ children, onClick, loeschen, menue, langDruecken, gesperrt = false, beschriftung }: {
  children: ReactNode
  onClick: () => void
  /** Wischen nach links zeigt „Löschen“ (ganz durchziehen löscht sofort) */
  loeschen?: () => void
  menue?: MenuePunkt[]
  /** Lange drücken (Touch) führt das aus statt das Menü zu öffnen; Rechtsklick zeigt weiter das Menü */
  langDruecken?: () => void
  /** z. B. im Auswahlmodus: kein Wischen, kein Menü */
  gesperrt?: boolean
  beschriftung?: string
}) {
  const [versatz, setVersatz] = useState(0)
  const [ziehtGerade, setZiehtGerade] = useState(false)
  const [menueOrt, setMenueOrt] = useState<{ x: number; y: number } | null>(null)
  const rahmen = useRef<HTMLDivElement>(null)
  const zug = useRef<{ x: number; y: number; start: number; richtung: 'h' | 'v' | null; id: number } | null>(null)
  const klickSperre = useRef(false)
  const timer = useRef<number | null>(null)
  const offen = versatz !== 0 && !ziehtGerade

  const timerWeg = () => { if (timer.current !== null) { clearTimeout(timer.current); timer.current = null } }

  // Offene Zeile schließt sich, sobald woanders getippt wird
  useEffect(() => {
    if (!offen) return
    const weg = (e: PointerEvent) => { if (!rahmen.current?.contains(e.target as Node)) setVersatz(0) }
    document.addEventListener('pointerdown', weg)
    return () => document.removeEventListener('pointerdown', weg)
  }, [offen])

  useEffect(() => { if (gesperrt) setVersatz(0) }, [gesperrt])
  useEffect(() => timerWeg, [])

  const wischbar = !!loeschen && !gesperrt

  function runter(e: React.PointerEvent) {
    if (e.button !== 0) return
    zug.current = { x: e.clientX, y: e.clientY, start: versatz, richtung: null, id: e.pointerId }
    klickSperre.current = false
    if ((menue || langDruecken) && !gesperrt && e.pointerType !== 'mouse') {
      const { clientX: x, clientY: y } = e
      timer.current = window.setTimeout(() => {
        timer.current = null
        klickSperre.current = true
        zug.current = null
        setZiehtGerade(false)
        setVersatz(0)
        navigator.vibrate?.(10)
        if (langDruecken) langDruecken()
        else setMenueOrt({ x, y })
      }, LANG_DRUECKEN_MS)
    }
  }

  function bewegen(e: React.PointerEvent) {
    const z = zug.current
    if (!z || z.id !== e.pointerId) return
    const dx = e.clientX - z.x, dy = e.clientY - z.y
    if (z.richtung === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      timerWeg()
      z.richtung = Math.abs(dx) > Math.abs(dy) && wischbar ? 'h' : 'v'
      if (z.richtung === 'h') {
        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
        setZiehtGerade(true)
      }
    }
    if (z.richtung === 'h') {
      const breite = rahmen.current?.offsetWidth ?? 320
      setVersatz(Math.min(0, Math.max(-breite, z.start + dx)))
    }
  }

  function hoch(e: React.PointerEvent) {
    timerWeg()
    const z = zug.current
    zug.current = null
    if (!z || z.id !== e.pointerId || z.richtung !== 'h') return
    klickSperre.current = true
    setZiehtGerade(false)
    const breite = rahmen.current?.offsetWidth ?? 320
    if (versatz < -breite * 0.6 && loeschen) {
      setVersatz(-breite)                                   // ganz durchgezogen → löschen
      window.setTimeout(loeschen, 180)
    } else {
      setVersatz(versatz < -KNOPF_BREITE / 2 ? -KNOPF_BREITE : 0)
    }
  }

  function abbrechen() {
    timerWeg()
    if (zug.current?.richtung === 'h') setVersatz(0)
    zug.current = null
    setZiehtGerade(false)
  }

  function klick() {
    if (klickSperre.current) { klickSperre.current = false; return }
    if (versatz !== 0) { setVersatz(0); return }
    onClick()
  }

  return (
    <div ref={rahmen} className="wisch-rahmen">
      {wischbar && versatz !== 0 && (
        <button
          type="button"
          className="wisch-loeschen"
          style={{ width: Math.max(KNOPF_BREITE, -versatz) }}
          onClick={() => { setVersatz(0); loeschen?.() }}
          tabIndex={offen ? 0 : -1}
          aria-hidden={!offen}
        >
          <Trash size={18} /> Löschen
        </button>
      )}
      <button
        type="button"
        className={`zeile zeile-knopf wisch-inhalt ${wischbar ? 'wisch-aktiv' : ''} ${ziehtGerade ? '' : 'wisch-federn'}`}
        style={{ transform: versatz ? `translateX(${versatz}px)` : undefined }}
        aria-label={beschriftung}
        onPointerDown={runter}
        onPointerMove={bewegen}
        onPointerUp={hoch}
        onPointerCancel={abbrechen}
        onClick={klick}
        onContextMenu={(e) => {
          if (!menue || gesperrt) return
          e.preventDefault()
          timerWeg()
          setMenueOrt({ x: e.clientX, y: e.clientY })
        }}
      >
        {children}
      </button>
      {menueOrt && menue && <KontextMenue ort={menueOrt} punkte={menue} schliessen={() => setMenueOrt(null)} />}
    </div>
  )
}

/** Schwebendes Menü an einer Bildschirmstelle (über ein Portal, damit nichts es abschneidet) */
export function KontextMenue({ ort, punkte, schliessen, ueberschrift }: {
  ort: { x: number; y: number }
  punkte: MenuePunkt[]
  schliessen: () => void
  /** kleine graue Überschrift über den Punkten (wie `Section("…")` im Menü) */
  ueberschrift?: string
}) {
  const kasten = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState(ort)

  // Im Fenster halten
  useLayoutEffect(() => {
    const k = kasten.current
    if (!k) return
    const b = k.offsetWidth, h = k.offsetHeight
    setPos({
      x: Math.max(8, Math.min(ort.x, window.innerWidth - b - 8)),
      y: Math.max(8, Math.min(ort.y, window.innerHeight - h - 8)),
    })
  }, [ort])

  const hintergrund = useRef<HTMLDivElement>(null)
  useScrollSperre(hintergrund)

  useEffect(() => {
    const taste = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); schliessen() } }
    window.addEventListener('keydown', taste, true)
    return () => window.removeEventListener('keydown', taste, true)
  }, [schliessen])

  return createPortal(
    // Ereignisse nicht an die Zeile weiterreichen (React leitet sie auch durch Portale nach oben)
    <div
      ref={hintergrund}
      className="menue-hintergrund"
      onPointerDown={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) schliessen() }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); schliessen() }}
    >
      <div ref={kasten} className="menue" role="menu" style={{ left: pos.x, top: pos.y }}>
        {ueberschrift && <div className="menue-ueberschrift">{ueberschrift}</div>}
        {punkte.map((p, i) => (
          <button
            key={`${i}-${p.text}`}
            type="button"
            role="menuitem"
            className={`menue-punkt ${p.destruktiv ? 'rot' : ''} ${p.trenner ? 'menue-trenner' : ''}`}
            onClick={() => { schliessen(); p.ausfuehren() }}
          >
            <span className="wachsen">{p.text}</span>
            {p.symbol}
          </button>
        ))}
      </div>
    </div>,
    document.body,
  )
}
