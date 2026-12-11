import { useEffect, useRef, type RefObject } from 'react'

/** Markiert Bereiche, die seitliches Wischen selbst behandeln – die Tab-Seiten blättern dort nicht */
export const EIGENES_WISCHEN = 'data-eigenes-wischen'

const SCHWELLE_FINGER = 50
const SCHWELLE_RAD = 40

/**
 * Seitliches Wischen auf einem Bereich (Finger am iPhone, zwei Finger auf dem Trackpad am Mac):
 * `blaettern(+1)` = nach links gewischt (weiter), `blaettern(-1)` = nach rechts gewischt (zurück).
 * Senkrechtes Scrollen bleibt unberührt. Der Bereich folgt dem Finger ein Stück.
 *
 * Der Bereich braucht `touch-action: pan-y` und das Attribut `EIGENES_WISCHEN`.
 */
export function useSeitlichWischen(ref: RefObject<HTMLElement | null>, blaettern: (richtung: 1 | -1) => void) {
  const blaetternRef = useRef(blaettern)
  blaetternRef.current = blaettern

  useEffect(() => {
    const el = ref.current
    if (!el) return

    // Finger
    let start: { x: number; y: number } | null = null
    let seitlich: boolean | null = null
    let dx = 0
    const zuruecksetzen = (sanft: boolean) => {
      el.style.transition = sanft ? 'transform 0.2s ease-out' : ''
      el.style.transform = ''
    }
    const beginn = (e: TouchEvent) => {
      if (e.touches.length !== 1) { start = null; return }
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY }
      seitlich = null
      dx = 0
      el.style.transition = ''
    }
    const bewegung = (e: TouchEvent) => {
      if (!start) return
      dx = e.touches[0].clientX - start.x
      const dy = e.touches[0].clientY - start.y
      if (seitlich === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) seitlich = Math.abs(dx) > Math.abs(dy)
      if (!seitlich) return
      if (e.cancelable) e.preventDefault()
      el.style.transform = `translateX(${dx * 0.35}px)`
    }
    const ende = () => {
      if (start && seitlich && Math.abs(dx) >= SCHWELLE_FINGER) blaetternRef.current(dx < 0 ? 1 : -1)
      if (start && seitlich) zuruecksetzen(true)
      start = null
    }

    // Trackpad: eine Geste = ein Monat; Nachschwung schlucken, bis eine Pause kommt
    let summe = 0
    let gesperrt = false
    let letzteZeit = -Infinity
    const rad = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
      e.preventDefault()
      if (e.timeStamp - letzteZeit > 200) { gesperrt = false; summe = 0 }
      letzteZeit = e.timeStamp
      if (gesperrt) return
      summe += e.deltaX
      if (Math.abs(summe) < SCHWELLE_RAD) return
      gesperrt = true
      blaetternRef.current(summe > 0 ? 1 : -1)
    }

    el.addEventListener('touchstart', beginn, { passive: true })
    el.addEventListener('touchmove', bewegung, { passive: false })
    el.addEventListener('touchend', ende, { passive: true })
    el.addEventListener('touchcancel', ende, { passive: true })
    el.addEventListener('wheel', rad, { passive: false })
    return () => {
      el.removeEventListener('touchstart', beginn)
      el.removeEventListener('touchmove', bewegung)
      el.removeEventListener('touchend', ende)
      el.removeEventListener('touchcancel', ende)
      el.removeEventListener('wheel', rad)
    }
  }, [ref])
}
