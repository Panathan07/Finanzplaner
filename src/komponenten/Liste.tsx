import type { ReactNode } from 'react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import { useTab } from './TabSeiten'

/** Gruppierte Liste im iOS-Stil (wie `Liste`/`Section` in der Swift-App). */
export function Sektion({ titel, fuss, children }: { titel?: string; fuss?: ReactNode; children: ReactNode }) {
  return (
    <section className="sektion">
      {titel && <h2 className="sektion-titel">{titel}</h2>}
      <div className="sektion-inhalt">{children}</div>
      {fuss && <p className="sektion-fuss">{fuss}</p>}
    </section>
  )
}

export function Zeile({ children, onClick }: { children: ReactNode; onClick?: () => void }) {
  if (onClick) {
    return (
      <button className="zeile zeile-knopf" onClick={onClick}>
        {children}
      </button>
    )
  }
  return <div className="zeile">{children}</div>
}

/**
 * Seitenkopf wie die Navigationsleiste auf dem iPhone:
 * - oben eine Leiste mit ‹ Zurück links und Knöpfen rechts – sie bleibt beim Scrollen oben kleben
 * - darunter der große Titel; ist er weggescrollt, erscheint er klein in der Mitte der Leiste
 */
export function Kopf({ titel, rechts, zurueck }: { titel: string; rechts?: ReactNode; zurueck?: { text?: string; ausfuehren: () => void } }) {
  const { scroller } = useTab()
  /** 0 = ganz oben, 1 = Inhalt läuft unter die Leiste (Hintergrund an), 2 = großer Titel weg (kleiner Titel an) */
  const [stufe, setStufe] = useState(0)
  const leiste = useRef<HTMLDivElement>(null)
  const links = useRef<HTMLDivElement>(null)
  const rechtsRef = useRef<HTMLDivElement>(null)
  const titelRef = useRef<HTMLDivElement>(null)
  /** Platz des kleinen Titels: möglichst mittig, sonst etwas verschoben in die freie Lücke (wie iOS) */
  const [platz, setPlatz] = useState({ breite: 0, versatz: 0 })

  useLayoutEffect(() => {
    const messen = () => {
      const innen = (leiste.current?.clientWidth ?? 0) - 32
      const l = links.current?.offsetWidth ?? 0
      const r = rechtsRef.current?.offsetWidth ?? 0
      const abstand = 10
      const natuerlich = titelRef.current?.scrollWidth ?? 0
      const breite = Math.max(0, Math.min(natuerlich, innen - l - r - 2 * abstand))
      const mitte = (innen - breite) / 2
      const links0 = Math.min(Math.max(mitte, l + abstand), innen - r - abstand - breite)
      setPlatz({ breite, versatz: links0 - mitte })
    }
    messen()
    const beobachter = new ResizeObserver(messen)
    for (const el of [leiste.current, links.current, rechtsRef.current]) if (el) beobachter.observe(el)
    return () => beobachter.disconnect()
  }, [titel])

  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const pruefen = () => setStufe(el.scrollTop > 40 ? 2 : el.scrollTop > 0 ? 1 : 0)
    pruefen()
    el.addEventListener('scroll', pruefen, { passive: true })
    return () => el.removeEventListener('scroll', pruefen)
  }, [scroller])

  return (
    <>
      <div className={`navleiste${stufe >= 1 ? ' navleiste-hinterlegt' : ''}${stufe === 2 ? ' navleiste-fest' : ''}`} ref={leiste}>
        <div className="navleiste-links" ref={links}>
          {zurueck && (
            <button className="kopf-zurueck" onClick={zurueck.ausfuehren}>
              <ChevronLeft size={26} strokeWidth={2.4} /> {zurueck.text ?? 'Zurück'}
            </button>
          )}
        </div>
        <div
          className="navleiste-titel"
          ref={titelRef}
          aria-hidden
          style={{
            maxWidth: platz.breite,
            transform: `translateX(calc(-50% + ${platz.versatz}px))`,
            visibility: platz.breite < 40 ? 'hidden' : undefined,
          }}
        >
          {titel}
        </div>
        <div className="navleiste-rechts" ref={rechtsRef}>{rechts}</div>
      </div>
      <header className="kopf">
        <h1>{titel}</h1>
      </header>
    </>
  )
}

/** Leerer Zustand (wie ContentUnavailableView) */
export function Leer({ symbol, titel, text }: { symbol: ReactNode; titel: string; text: string }) {
  return (
    <div className="leer">
      <div className="leer-symbol">{symbol}</div>
      <h3>{titel}</h3>
      <p>{text}</p>
    </div>
  )
}
