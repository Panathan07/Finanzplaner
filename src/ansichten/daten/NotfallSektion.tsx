import { useEffect, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { Feld } from '../../komponenten/Felder'
import { Sektion, Zeile } from '../../komponenten/Liste'
import { Dialog } from '../../komponenten/Dialog'
import { notfallAenderungen, notfallStandLesen, type NotfallStand } from '../../daten/notfall'

const datumFormat = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' })

/** Aktueller Stand der Notfall-Sicherung (null = keine vorhanden); aktualisiert sich bei neuer Sicherung */
export function useNotfallStand(): NotfallStand | null {
  const [stand, setStand] = useState<NotfallStand | null>(null)
  useEffect(() => {
    let aktiv = true
    const lesen = () => { void notfallStandLesen().then((s) => { if (aktiv) setStand(s) }) }
    lesen()
    const gesichert = (e: Event) => setStand((e as CustomEvent<NotfallStand>).detail)
    notfallAenderungen.addEventListener('gesichert', gesichert)
    notfallAenderungen.addEventListener('wiederhergestellt', lesen)
    return () => {
      aktiv = false
      notfallAenderungen.removeEventListener('gesichert', gesichert)
      notfallAenderungen.removeEventListener('wiederhergestellt', lesen)
    }
  }, [])
  return stand
}

/** Abschnitt „Notfall-Sicherung“ – nur sichtbar, wenn es eine Sicherung gibt */
export function NotfallSektion({ deaktiviert, wiederherstellen }: { deaktiviert: boolean; wiederherstellen: () => void }) {
  const stand = useNotfallStand()
  const [fragen, setFragen] = useState(false)
  if (!stand) return null

  return (
    <div className="einblenden">
      <Sektion
        titel="Notfall-Sicherung"
        fuss="Läuft gerade ein Abgleich und es kommt eine Änderung oder ein neuer Abgleich dazu, oder schlägt ein Abgleich fehl, sichert die App alle Daten zusätzlich auf diesem Gerät."
      >
        <Feld titel="Gesichert am"><span className="zahl">{datumFormat.format(stand.datum)}</span></Feld>
        <Feld titel="Inhalt">
          <span className="zahl">{stand.buchungen} Buchung{stand.buchungen === 1 ? '' : 'en'}</span>
        </Feld>
        <Zeile onClick={deaktiviert ? undefined : () => setFragen(true)}>
          <span className={`daten-aktion ${deaktiviert ? 'daten-aus' : ''}`}>
            <RotateCcw size={20} /> Aus Notfall-Sicherung wiederherstellen
          </span>
        </Zeile>
      </Sektion>
      {fragen && (
        <Dialog
          titel="Aus Notfall-Sicherung wiederherstellen?"
          text="Fehlende Einträge aus der Sicherung werden zurückgeholt. Vorhandene Einträge bleiben, nichts wird doppelt. Seitdem gelöschte Einträge können dabei wieder auftauchen."
          knoepfe={[{ text: 'Wiederherstellen', ausfuehren: wiederherstellen }]}
          schliessen={() => setFragen(false)}
        />
      )}
    </div>
  )
}
