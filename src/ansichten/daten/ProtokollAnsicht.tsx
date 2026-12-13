/** Daten › Änderungsprotokoll: die letzten 100 Änderungen auf diesem Gerät – was hat ein Abgleich oder Import geändert? */
import { useEffect, useState } from 'react'
import { History } from 'lucide-react'
import { Kopf, Leer, Sektion, Zeile } from '../../komponenten/Liste'
import { ZeilenKnopf } from '../../komponenten/Felder'
import { Dialog } from '../../komponenten/Dialog'
import { protokollLaden, protokollLeeren } from '../../daten/protokoll'
import { protokollText, type ProtokollEintrag } from '../../logik/protokoll'

const zeitFormat = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })
const tagFormat = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

export function ProtokollAnsicht({ zurueck }: { zurueck: () => void }) {
  const [liste, setListe] = useState<ProtokollEintrag[] | null>(null)
  const [leerenFragen, setLeerenFragen] = useState(false)

  useEffect(() => { void protokollLaden().then(setListe) }, [])

  // Nach Tag gruppiert, neueste zuerst
  const tage: [string, ProtokollEintrag[]][] = []
  for (const e of liste ?? []) {
    const tag = tagFormat.format(e.zeit)
    const letzter = tage[tage.length - 1]
    if (letzter && letzter[0] === tag) letzter[1].push(e)
    else tage.push([tag, [e]])
  }

  return (
    <div className="daten">
      <Kopf titel="Änderungsprotokoll" zurueck={{ text: 'Daten', ausfuehren: zurueck }} />
      {liste !== null && liste.length === 0 && (
        <Leer
          symbol={<History size={44} strokeWidth={1.6} />}
          titel="Noch keine Änderungen"
          text="Hier steht, was Eingaben, Abgleich, Importe und Daueraufträge auf diesem Gerät geändert haben – die letzten 100 Einträge."
        />
      )}
      {tage.map(([tag, eintraege], i) => (
        <Sektion key={tag} titel={tag} fuss={i === tage.length - 1 ? 'Nur auf diesem Gerät gespeichert – wird nicht synchronisiert.' : undefined}>
          {eintraege.map((e) => (
            <Zeile key={`${e.zeit}-${e.quelle}`}>
              <span className="protokoll-zeile wachsen">
                <span className="protokoll-kopf">
                  <span className="fett">{e.quelle}</span>
                  <span className="klein zweit zahl">{zeitFormat.format(e.zeit).split(', ')[1]}</span>
                </span>
                <span className="klein">{protokollText(e)}</span>
                {e.beispiele.length > 0 && <span className="klein zweit abschneiden">{e.beispiele.join(', ')}</span>}
              </span>
            </Zeile>
          ))}
        </Sektion>
      ))}
      {liste !== null && liste.length > 0 && (
        <Sektion>
          <ZeilenKnopf art="rot" onClick={() => setLeerenFragen(true)}>Protokoll leeren</ZeilenKnopf>
        </Sektion>
      )}
      {leerenFragen && (
        <Dialog
          titel="Protokoll leeren?"
          text="Nur das Protokoll wird gelöscht – deine Daten bleiben, wie sie sind."
          knoepfe={[{ text: 'Leeren', destruktiv: true, ausfuehren: () => void protokollLeeren().then(() => setListe([])) }]}
          schliessen={() => setLeerenFragen(false)}
        />
      )}
    </div>
  )
}
