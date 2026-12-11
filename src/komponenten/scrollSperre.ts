/**
 * Hält Wischbewegungen innerhalb einer Überlagerung (Blatt, Dialog, Menü):
 * Gescrollt wird nur, was in der Überlagerung selbst scrollen kann – nie der Hintergrund.
 *
 * Nötig für iPhone (Safari/Chrome): Dort reicht `overflow: hidden` am Hintergrund nicht. Ist die
 * Tastatur offen oder ist der Inhalt des Blatts am Ende, verschiebt iOS sonst die ganze Seite.
 */
import { useEffect, type RefObject } from 'react'

function kannScrollen(start: EventTarget | null, grenze: HTMLElement, dy: number): boolean {
  for (let el = start instanceof Element ? start : null; el && el !== grenze; el = el.parentElement) {
    if (!(el instanceof HTMLElement) || el.scrollHeight <= el.clientHeight + 1) continue
    const oy = getComputedStyle(el).overflowY
    if (oy !== 'auto' && oy !== 'scroll') continue
    const oben = el.scrollTop <= 0
    const unten = el.scrollTop + el.clientHeight >= el.scrollHeight - 1
    // Nach unten ziehen (dy > 0) scrollt Richtung Anfang
    return dy > 0 ? !oben : !unten
  }
  return false
}

export function useScrollSperre(ref: RefObject<HTMLElement | null>, aktiv = true) {
  useEffect(() => {
    const el = ref.current
    if (!el || !aktiv) return
    let letzteY = 0
    const beginn = (e: TouchEvent) => { letzteY = e.touches[0]?.clientY ?? 0 }
    const bewegen = (e: TouchEvent) => {
      if (e.touches.length !== 1) return
      const y = e.touches[0].clientY
      const dy = y - letzteY
      letzteY = y
      if (dy !== 0 && !kannScrollen(e.target, el, dy)) e.preventDefault()
    }
    el.addEventListener('touchstart', beginn, { passive: true })
    el.addEventListener('touchmove', bewegen, { passive: false })
    return () => {
      el.removeEventListener('touchstart', beginn)
      el.removeEventListener('touchmove', bewegen)
    }
  }, [ref, aktiv])
}
