import { useRegisterSW } from 'virtual:pwa-register/react'

/** Neue Version auf GitHub Pages → kleiner Hinweis unten, Tippen lädt sie. */
export function UpdateHinweis() {
  const {
    needRefresh: [neu, setNeu],
    updateServiceWorker,
  } = useRegisterSW({
    // Beim Öffnen und dann stündlich nach einer neuen Version schauen
    onRegisteredSW(_url, registrierung) {
      if (registrierung) setInterval(() => void registrierung.update(), 60 * 60 * 1000)
    },
  })

  if (!neu) return null
  return (
    <div className="update einblenden" role="status">
      <span>Neue Version verfügbar</span>
      <button onClick={() => void updateServiceWorker(true)}>Neu laden</button>
      <button className="update-spaeter" onClick={() => setNeu(false)} aria-label="Später">✕</button>
    </div>
  )
}
