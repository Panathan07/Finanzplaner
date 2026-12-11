import { useEffect, useRef } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'

/** Bis so lange nach dem Öffnen wird eine neue Version ohne Rückfrage geladen – solange noch nichts berührt wurde */
const SOFORT_MS = 30_000

/**
 * Neue Version auf GitHub Pages: direkt nach dem Öffnen (noch nichts berührt) sofort laden,
 * sonst kleiner Hinweis unten.
 *
 * Auf dem iPhone (Web-App vom Home-Bildschirm) meldet der Service Worker den Wechsel nicht immer –
 * deshalb nach dem Umschalten spätestens nach kurzer Zeit selbst neu laden.
 */
export function UpdateHinweis() {
  const registrierungRef = useRef<ServiceWorkerRegistration | null>(null)
  const geoeffnet = useRef(performance.now())
  const beruehrt = useRef(false)
  const {
    needRefresh: [neu, setNeu],
    updateServiceWorker,
  } = useRegisterSW({
    // Beim Start, bei jedem Zurückkehren in die App und stündlich nach einer neuen Version schauen
    onRegisteredSW(_url, registrierung) {
      if (!registrierung) return
      registrierungRef.current = registrierung
      const pruefen = () => void registrierung.update().catch(() => undefined)
      pruefen()
      setInterval(pruefen, 60 * 60 * 1000)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          geoeffnet.current = performance.now()
          beruehrt.current = false
          pruefen()
        }
      })
    },
  })

  function aktualisieren() {
    let geladen = false
    const neuLaden = () => { if (!geladen) { geladen = true; location.reload() } }
    navigator.serviceWorker?.addEventListener('controllerchange', neuLaden)
    const wartend = registrierungRef.current?.waiting
    wartend?.addEventListener('statechange', () => { if (wartend.state === 'activated') neuLaden() })
    void updateServiceWorker(true)
    setTimeout(neuLaden, 2500)
  }

  // Erste Berührung merken: danach nicht mehr ungefragt neu laden
  useEffect(() => {
    const merken = () => { beruehrt.current = true }
    window.addEventListener('pointerdown', merken, true)
    window.addEventListener('keydown', merken, true)
    return () => {
      window.removeEventListener('pointerdown', merken, true)
      window.removeEventListener('keydown', merken, true)
    }
  }, [])

  // Gerade erst geöffnet und noch nichts angefangen → ohne Rückfrage auf die neue Version wechseln
  useEffect(() => {
    if (neu && !beruehrt.current && performance.now() - geoeffnet.current < SOFORT_MS) aktualisieren()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [neu])

  if (!neu) return null
  return (
    <div className="update einblenden" role="status">
      <span>Neue Version verfügbar</span>
      <button onClick={aktualisieren}>Neu laden</button>
      <button className="update-spaeter" onClick={() => setNeu(false)} aria-label="Später">✕</button>
    </div>
  )
}
