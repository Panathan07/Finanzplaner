/**
 * Die Tabs liegen nebeneinander in einer waagerechten Scroll-Fläche mit Einrasten:
 * - iPhone: mit dem Finger nach links/rechts wischen
 * - Mac: mit zwei Fingern auf dem Trackpad seitlich scrollen (wie am Handy)
 * - Tippen in der Tab-Leiste gleitet zum Tab; erneutes Tippen scrollt nach oben
 *
 * Jeder Tab scrollt für sich (behält seine Position) und hat „Zum Aktualisieren ziehen“.
 */
import { EIGENES_WISCHEN } from './seitlichWischen'
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { RefreshCw } from 'lucide-react'

interface TabInfo {
  /** Ist dieser Tab gerade sichtbar? (Tastenkürzel nur dann) */
  aktiv: boolean
  /** Scroll-Fläche dieses Tabs (statt `window`) */
  scroller: RefObject<HTMLDivElement | null>
}

const TabKontext = createContext<TabInfo>({ aktiv: true, scroller: { current: null } })

export function useTab(): TabInfo {
  return useContext(TabKontext)
}

/** Scroll-Fläche des Tabs nach oben bzw. an eine Position setzen */
export function nachOben(scroller: RefObject<HTMLDivElement | null>, y = 0) {
  scroller.current?.scrollTo({ top: y })
}

export function TabSeiten<T extends string>({ tabs, aktiv, setzen, aktualisieren, seite }: {
  tabs: readonly T[]
  aktiv: T
  setzen: (t: T) => void
  aktualisieren: () => Promise<void>
  seite: (t: T) => ReactNode
}) {
  const leiste = useRef<HTMLDivElement>(null)
  const index = tabs.indexOf(aktiv)
  const aktivRef = useRef(aktiv)
  aktivRef.current = aktiv
  /** Ziel eines Gleitens per Tab-Leiste – solange es läuft, nicht nach Zwischenständen umschalten */
  const ziel = useRef<number | null>(null)
  const zielZeit = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** Tab wurde durch Wischen/Scrollen gewechselt → nicht selbst hingleiten (würde gegen den Finger arbeiten) */
  const vomScrollen = useRef(false)

  const breite = () => leiste.current?.clientWidth || 1

  // Gewählter Tab (über die Tab-Leiste) → hingleiten
  useEffect(() => {
    const el = leiste.current
    if (!el) return
    if (vomScrollen.current) {
      vomScrollen.current = false
      return
    }
    if (Math.abs(el.scrollLeft - index * breite()) < 2) return
    ziel.current = index
    clearTimeout(zielZeit.current)
    zielZeit.current = setTimeout(() => { ziel.current = null }, 900)
    const sanft = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({ left: index * breite(), behavior: sanft ? 'smooth' : 'auto' })
  }, [index])

  // Finger auf dem Bildschirm? (dann nicht selbst nachrücken)
  const beruehrt = useRef(false)
  const ruheZeit = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => {
    const el = leiste.current
    if (!el) return
    const an = () => { beruehrt.current = true }
    const aus = () => {
      beruehrt.current = false
      clearTimeout(ruheZeit.current)
      ruheZeit.current = setTimeout(() => einrastenRef.current(), 400)
    }
    el.addEventListener('touchstart', an, { passive: true })
    el.addEventListener('touchend', aus, { passive: true })
    el.addEventListener('touchcancel', aus, { passive: true })
    return () => {
      el.removeEventListener('touchstart', an)
      el.removeEventListener('touchend', aus)
      el.removeEventListener('touchcancel', aus)
    }
  }, [])

  /** Kommt das Scrollen zwischen zwei Tabs zum Stehen (z. B. Gleiten durch eine Berührung unterbrochen),
      auf den gewählten Tab nachrücken – iOS rastet dann nicht immer selbst ein */
  const einrasten = useCallback(() => {
    const el = leiste.current
    if (!el || beruehrt.current) return
    const ziel = tabs.indexOf(aktivRef.current) * breite()
    if (Math.abs(el.scrollLeft - ziel) > 1) el.scrollTo({ left: ziel, behavior: 'smooth' })
  }, [tabs])
  const einrastenRef = useRef(einrasten)
  einrastenRef.current = einrasten

  // Wischen/Scrollen → Tab-Leiste mitführen
  const gescrollt = useCallback(() => {
    const el = leiste.current
    if (!el) return
    clearTimeout(ruheZeit.current)
    ruheZeit.current = setTimeout(einrasten, 250)
    const i = Math.round(el.scrollLeft / breite())
    if (ziel.current !== null) {
      if (Math.abs(el.scrollLeft - ziel.current * breite()) < 2) ziel.current = null
      return
    }
    if (i !== index && tabs[i]) {
      vomScrollen.current = true
      setzen(tabs[i])
    }
  }, [index, setzen, tabs, einrasten])

  // Mac/PC: seitliches Scrollen mit dem Trackpad blättert wie am Handy genau einen Tab weiter –
  // in einer einzigen sanften Bewegung. Der Nachschwung des Trackpads wird geschluckt.
  useEffect(() => {
    const el = leiste.current
    if (!el) return
    let summe = 0
    /** Nach einem Blättern: Nachschwung ignorieren, bis eine neue Geste beginnt */
    let gesperrt = false
    let letzte = 0
    /** Stärkste Bewegung seit dem Blättern und ob sie seitdem deutlich abgeflaut ist */
    let spitze = 0
    let abgeflaut = false
    let geblaettertUm = -Infinity
    /** Zeitstempel des letzten Ereignisses (vom Gerät, unabhängig davon, wie beschäftigt die Seite ist) */
    let letzteZeit = -Infinity

    const rad = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
      if (document.body.classList.contains('blatt-offen')) return
      if (kannSelbstSeitlich(e.target, el, e.deltaX)) return
      if (e.target instanceof Element && e.target.closest(`[${EIGENES_WISCHEN}]`)) return
      e.preventDefault()
      const staerke = Math.abs(e.deltaX)
      // Pause zwischen zwei Ereignissen → Finger war weg, alles beginnt neu
      if (e.timeStamp - letzteZeit > 150) {
        gesperrt = false
        summe = 0
        letzte = 0
      }
      letzteZeit = e.timeStamp

      if (gesperrt) {
        // Eine Wischbewegung schwankt erst und flaut dann ab (Nachschwung). Neue Geste erst, wenn es
        // deutlich abgeflaut war und wieder stärker wird – oder die Richtung wechselt.
        spitze = Math.max(spitze, staerke)
        if (staerke < spitze * 0.4) abgeflaut = true
        const wiederStaerker = abgeflaut && staerke >= 6 && staerke > letzte * 1.5
        const andereRichtung = Math.sign(e.deltaX) !== Math.sign(summe) && staerke >= 4
        letzte = staerke
        if (!(wiederStaerker || andereRichtung)) return
        gesperrt = false
        summe = 0
      }
      letzte = staerke
      summe += e.deltaX
      // Neue Geste zählt – geblättert wird aber frühestens 0,2 s nach dem letzten Mal
      if (Math.abs(summe) < 30 || e.timeStamp - geblaettertUm < 200) return
      gesperrt = true
      spitze = staerke
      abgeflaut = false
      geblaettertUm = e.timeStamp
      const jetzt = tabs.indexOf(aktivRef.current)
      const naechster = tabs[jetzt + Math.sign(summe)]
      if (naechster) {
        aktivRef.current = naechster // sofort, damit ein schnelles zweites Wischen vom neuen Tab aus zählt
        setzen(naechster)
      }
    }
    el.addEventListener('wheel', rad, { passive: false })
    return () => el.removeEventListener('wheel', rad)
  }, [tabs, setzen])

  // Fenstergröße geändert (Mac-Fenster, Drehen) → am aktuellen Tab bleiben
  useLayoutEffect(() => {
    const anpassen = () => {
      const el = leiste.current
      if (el) el.scrollLeft = tabs.indexOf(aktivRef.current) * breite()
    }
    window.addEventListener('resize', anpassen)
    return () => window.removeEventListener('resize', anpassen)
  }, [tabs])

  return (
    <div className="seiten" ref={leiste} onScroll={gescrollt}>
      {tabs.map((t) => (
        <Seite key={t} aktiv={t === aktiv} aktualisieren={aktualisieren}>
          {seite(t)}
        </Seite>
      ))}
    </div>
  )
}

/** Liegt unter dem Zeiger ein Element, das selbst seitlich scrollen kann (z. B. breite Tabelle)? */
function kannSelbstSeitlich(ziel: EventTarget | null, grenze: HTMLElement, dx: number): boolean {
  for (let el = ziel instanceof HTMLElement ? ziel : null; el && el !== grenze; el = el.parentElement) {
    if (el.scrollWidth <= el.clientWidth + 1) continue
    const ox = getComputedStyle(el).overflowX
    if (ox !== 'auto' && ox !== 'scroll') continue
    if (dx > 0 ? el.scrollLeft + el.clientWidth < el.scrollWidth - 1 : el.scrollLeft > 0) return true
  }
  return false
}

// MARK: Eine Seite mit „Zum Aktualisieren ziehen“

const SCHWELLE = 70
const HALTEN = 54

function Seite({ aktiv, aktualisieren, children }: { aktiv: boolean; aktualisieren: () => Promise<void>; children: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null)
  const [zug, setZug] = useState(0)
  const [laedt, setLaedt] = useState(false)
  const [zieht, setZieht] = useState(false)
  const laedtRef = useRef(false)

  useEffect(() => {
    const el = scroller.current
    if (!el) return
    let start: { x: number; y: number } | null = null
    let richtung: 'offen' | 'runter' | 'nein' = 'nein'
    let weite = 0

    const beginn = (e: TouchEvent) => {
      if (laedtRef.current || e.touches.length !== 1 || el.scrollTop > 0 || document.body.classList.contains('blatt-offen')) {
        start = null
        return
      }
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY }
      richtung = 'offen'
      weite = 0
    }
    const bewegen = (e: TouchEvent) => {
      if (!start || richtung === 'nein') return
      const dx = e.touches[0].clientX - start.x
      const dy = e.touches[0].clientY - start.y
      if (richtung === 'offen') {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
        richtung = dy > 0 && dy > Math.abs(dx) && el.scrollTop <= 0 ? 'runter' : 'nein'
        if (richtung === 'nein') return
        setZieht(true)
      }
      e.preventDefault()
      // Widerstand wie bei iOS: je weiter, desto zäher
      weite = Math.min(130, dy * 0.5)
      setZug(Math.max(0, weite))
    }
    const ende = () => {
      if (richtung !== 'runter') {
        start = null
        return
      }
      start = null
      richtung = 'nein'
      setZieht(false)
      if (weite >= SCHWELLE) {
        laedtRef.current = true
        setLaedt(true)
        setZug(HALTEN)
        navigator.vibrate?.(10)
        const mindestens = new Promise((r) => setTimeout(r, 1000))
        void Promise.all([aktualisieren().catch(() => undefined), mindestens]).finally(() => {
          laedtRef.current = false
          setLaedt(false)
          setZug(0)
        })
      } else {
        setZug(0)
      }
    }

    el.addEventListener('touchstart', beginn, { passive: true })
    el.addEventListener('touchmove', bewegen, { passive: false })
    el.addEventListener('touchend', ende)
    el.addEventListener('touchcancel', ende)
    return () => {
      el.removeEventListener('touchstart', beginn)
      el.removeEventListener('touchmove', bewegen)
      el.removeEventListener('touchend', ende)
      el.removeEventListener('touchcancel', ende)
    }
  }, [aktualisieren])

  const anteil = Math.min(1, zug / SCHWELLE)
  // Gleiches Objekt, solange sich `aktiv` nicht ändert → Seiteninhalt wird beim Ziehen nicht neu gezeichnet
  const info = useMemo(() => ({ aktiv, scroller }), [aktiv])

  return (
    <TabKontext.Provider value={info}>
      <div className="seite" ref={scroller} aria-hidden={!aktiv} inert={!aktiv}>
        <div className={`ziehen ${zieht ? '' : 'ziehen-gleiten'}`} style={{ height: zug }} aria-hidden />
        <span
          className={`ziehen-symbol ${zieht ? '' : 'ziehen-gleiten'} ${laedt || anteil >= 1 ? 'ziehen-bereit' : ''}`}
          style={{
            top: `calc(var(--oben) + ${Math.max(0, zug / 2 - 12)}px)`,
            opacity: laedt ? 1 : anteil,
            // Beim Ziehen dreht der Pfeil mit dem Finger, beim Laden dreht er sich von selbst (inneres Element)
            transform: laedt ? undefined : `rotate(${anteil * 270}deg)`,
          }}
          aria-hidden
        >
          <span className={laedt ? 'ziehen-dreht' : 'ziehen-still'}>
            <RefreshCw size={20} strokeWidth={2.2} />
          </span>
        </span>
        {children}
      </div>
    </TabKontext.Provider>
  )
}
