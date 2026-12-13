/** „Wiederholen“ im Buchungsformular: Zustand (Hook) und Felder – beim Sichern entsteht daraus ein Dauerauftrag */
import { useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import type { Einheit, EndeArt, Zeitpunkt } from '../../daten/modelle'
import { ausIsoTag, isoTag, plusJahre, tagesAnfang } from '../../logik/datum'
import {
  beschreibung, einheitText, endeArtTitel, rhythmusVorlagen, type RhythmusVorlage, type Terminplan,
} from '../../logik/planer'
import { Feld, Segmente } from '../../komponenten/Felder'
import { Sektion, Zeile } from '../../komponenten/Liste'

const ENDE_ARTEN: EndeArt[] = ['nie', 'datum', 'anzahl']
const EINHEITEN: Einheit[] = ['tage', 'wochen', 'monate', 'jahre']

export interface Wiederholung {
  /** 'nie' = keine Wiederholung */
  vorlage: RhythmusVorlage
  intervall: number
  einheit: Einheit
  endeArt: EndeArt
  ende: Zeitpunkt
  anzahl: number
}

/** Zustand der Wiederholung; `start` = Datum der Buchung (für das vorgeschlagene Enddatum in einem Jahr) */
export function useWiederholung(start: Zeitpunkt) {
  const [w, setW] = useState<Wiederholung>(() => ({
    vorlage: 'nie', intervall: 1, einheit: 'monate', endeArt: 'nie', ende: plusJahre(tagesAnfang(start), 1), anzahl: 12,
  }))
  const aendern = (teil: Partial<Wiederholung>) => setW((x) => ({ ...x, ...teil }))
  /** Vorlage wählen („monatlich“ …) – setzt Intervall und Einheit mit */
  const vorlageWaehlen = (id: RhythmusVorlage) => {
    const werte = rhythmusVorlagen.find((v) => v.id === id)?.werte
    aendern(werte ? { vorlage: id, intervall: werte[0], einheit: werte[1] } : { vorlage: id })
  }
  return { wiederholung: w, aendern, vorlageWaehlen }
}

/** Terminplan ab dem Buchungsdatum */
export function planVon(w: Wiederholung, datum: Zeitpunkt): Terminplan {
  return { start: tagesAnfang(datum), intervall: w.intervall, einheit: w.einheit, endeArt: w.endeArt, ende: w.ende, anzahl: w.anzahl }
}

export function WiederholungFelder({ w, datum, aendern, vorlageWaehlen }: {
  w: Wiederholung
  datum: Zeitpunkt
  aendern: (teil: Partial<Wiederholung>) => void
  vorlageWaehlen: (id: RhythmusVorlage) => void
}) {
  return (
    <Sektion
      fuss={w.vorlage !== 'nie'
        ? `Es wird ein Dauerauftrag angelegt: ${beschreibung(planVon(w, datum))} Weitere Termine werden automatisch eingetragen – verwalten kannst du ihn im Tab „Planung“.`
        : undefined}
    >
      <Feld titel="Wiederholen">
        <select value={w.vorlage} onChange={(e) => vorlageWaehlen(e.target.value as RhythmusVorlage)}>
          {rhythmusVorlagen.map((v) => <option key={v.id} value={v.id}>{v.titel}</option>)}
        </select>
      </Feld>
      {w.vorlage === 'eigener' && (
        <>
          <Zeile>
            <span className="wachsen">{`Alle ${w.intervall} ${einheitText[w.einheit][w.intervall === 1 ? 0 : 1]}`}</span>
            <Stepper wert={w.intervall} setzen={(intervall) => aendern({ intervall })} min={1} max={365} />
          </Zeile>
          <Zeile>
            <Segmente werte={EINHEITEN} wert={w.einheit} setzen={(einheit) => aendern({ einheit })} titel={(e) => einheitText[e][1]} />
          </Zeile>
        </>
      )}
      {w.vorlage !== 'nie' && (
        <>
          <Feld titel="Endet">
            <select value={w.endeArt} onChange={(e) => aendern({ endeArt: e.target.value as EndeArt })}>
              {ENDE_ARTEN.map((e) => <option key={e} value={e}>{endeArtTitel[e]}</option>)}
            </select>
          </Feld>
          {w.endeArt === 'datum' && (
            <Feld titel="Enddatum">
              <input
                type="date"
                min={isoTag(datum)}
                value={isoTag(w.ende)}
                onChange={(e) => { const t = ausIsoTag(e.target.value); if (t !== null) aendern({ ende: Math.max(t, tagesAnfang(datum)) }) }}
              />
            </Feld>
          )}
          {w.endeArt === 'anzahl' && (
            <Zeile>
              <span className="wachsen">{`Nach ${w.anzahl} Termin${w.anzahl === 1 ? '' : 'en'}`}</span>
              <Stepper wert={w.anzahl} setzen={(anzahl) => aendern({ anzahl })} min={1} max={999} />
            </Zeile>
          )}
        </>
      )}
    </Sektion>
  )
}

/** − / + wie `Stepper` */
function Stepper({ wert, setzen, min, max }: { wert: number; setzen: (n: number) => void; min: number; max: number }) {
  return (
    <span className="monat-stepper">
      <button type="button" aria-label="Weniger" disabled={wert <= min} onClick={() => setzen(Math.max(min, wert - 1))}><Minus size={16} /></button>
      <button type="button" aria-label="Mehr" disabled={wert >= max} onClick={() => setzen(Math.min(max, wert + 1))}><Plus size={16} /></button>
    </span>
  )
}
