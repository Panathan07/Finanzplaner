/** Ladekreis mit Text über der Ansicht (wie `.ladeAnzeige` in der App) */
export function LadeAnzeige({ text }: { text: string | null }) {
  if (!text) return null
  return (
    <div className="lade-hintergrund einblenden" role="status" aria-live="polite">
      <div className="lade-karte">
        <div className="ladekreis" />
        <span>{text}</span>
      </div>
    </div>
  )
}

/** Kurz warten, damit der Ladekreis erst gezeichnet wird (wie Task.sleep(80 ms) in der App) */
export const zeichnenLassen = () => new Promise((r) => setTimeout(r, 80))
