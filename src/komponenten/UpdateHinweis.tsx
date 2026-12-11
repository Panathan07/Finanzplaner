import { useEffect, useRef } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'

/** So lange nach dem Öffnen wird eine neue Version ohne Rückfrage geladen (noch nichts angefangen) */
const SOFORT_MS = 6000

/**
 * Neue Version auf GitHub Pages: kurz nach dem Öffnen sofort laden, sonst kleiner Hinweis unten.
 *
 * Auf dem iPhone (Web-App vom Home-Bildschirm) meldet der Service Worker den Wechsel nicht immer –
 * deshalb nach dem Umschalten spätestens nach kurzer Zeit selbst neu laden.
 */
export function UpdateHinweis() {
  const registrierungRef = useRef<ServiceWorkerRegistration | null>(null)
  const geoeffnet = useRef(performance.now())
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

  // Gerade erst geöffnet → ohne Rückfrage auf die neue Version wechseln
  useEffect(() => {
    if (neu && performance.now() - geoeffnet.current < SOFORT_MS) aktualisieren()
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
