/**
 * „Wert aus dem Broker eintragen“: je Wertpapier den Wert in Euro (wie S Broker ihn anzeigt), optional die Stückzahl.
 * Höchstens ein Wert je Wertpapier und Tag – ein zweiter Eintrag am selben Tag ersetzt den ersten.
 */
import { useState } from 'react'
import { useDaten } from '../../daten/DatenKontext'
import type { Bewertung, Konto } from '../../daten/modelle'
import { betragBereinigen } from '../../logik/betrag'
import { ausIsoTag, isoTag, tagesAnfang } from '../../logik/datum'
import { bewertungSetzen, stueckAusText, wertpapiereVon, wertpapierWert } from '../../logik/depot'
import { euro } from '../../logik/geld'
import { Feld } from '../../komponenten/Felder'
import { Sektion } from '../../komponenten/Liste'
import { Sheet } from '../../komponenten/Sheet'
import { standAusText } from './KontoFormular'

export function WertEintragen({ depot, nur, schliessen }: { depot: Konto; nur?: string; schliessen: () => void }) {
  const { bestand, bewertungenSetzen } = useDaten()
  const heute = tagesAnfang(Date.now())
  const papiere = wertpapiereVon(depot.kennung, bestand).filter((w) => (nur ? w.kennung === nur : !w.archiviert))
  const [datum, setDatum] = useState(heute)
  const [werte, setWerte] = useState<Record<string, string>>({})
  const [stueck, setStueck] = useState<Record<string, string>>({})

  const zeilen = papiere.map((w) => {
    const wertText = werte[w.kennung] ?? ''
    const stueckTextFeld = stueck[w.kennung] ?? ''
    const wert = standAusText(wertText)
    const st = stueckTextFeld.trim() === '' ? null : stueckAusText(stueckTextFeld)
    return {
      w, wertText, stueckTextFeld, wert, st,
      falsch: (wertText !== '' && wert === null) || (stueckTextFeld.trim() !== '' && st === null),
      jetzt: wertpapierWert(w, bestand.buchungen, bestand.bewertungen, datum),
    }
  })
  const fertig = zeilen.filter((z) => z.wert !== null && !z.falsch)
  const ungueltig = fertig.length === 0 || zeilen.some((z) => z.falsch)

  function speichern() {
    if (ungueltig) return
    let liste: Bewertung[] = [...(bestand.bewertungen ?? [])]
    for (const z of fertig) {
      liste = bewertungSetzen(liste, { wertpapier: z.w.kennung, datum, wert: z.wert!, stueck: z.st, kurs: null, quelle: 'hand' })
    }
    void bewertungenSetzen(liste)
    schliessen()
  }

  return (
    <Sheet titel="Wert eintragen" offen schliessen={schliessen} aktion={{ text: 'Sichern', ausfuehren: speichern, deaktiviert: ungueltig }}>
      <Sektion fuss="Schau in deinen Broker (z. B. S Broker → Depot) und schreib je Wertpapier den aktuellen Wert in Euro ab. Leere Felder bleiben, wie sie sind.">
        <Feld titel="Stand am">
          <input type="date" value={isoTag(datum)} max={isoTag(heute)}
            onChange={(e) => { const t = ausIsoTag(e.target.value); if (t !== null) setDatum(Math.min(t, heute)) }} />
        </Feld>
      </Sektion>

      {zeilen.map((z, i) => (
        <Sektion key={z.w.kennung} titel={z.w.name} fuss={i === zeilen.length - 1 ? 'Stück sind optional – mit ihnen schätzt die App die Stückzahl künftiger Sparraten und kann den Einstand nach FIFO rechnen.' : undefined}>
          <Feld titel="Wert">
            <span className="konto-betrag">
              <input className="zahl konto-betrag-eingabe" inputMode="decimal" aria-label={`Wert ${z.w.name}`} autoFocus={i === 0}
                placeholder={`≈ ${euro(z.jetzt.wert).replace(/\s?€/, '')}`}
                value={z.wertText} onChange={(e) => setWerte({ ...werte, [z.w.kennung]: betragBereinigen(e.target.value) })} />
              <span className="zweit">€</span>
            </span>
          </Feld>
          <Feld titel="Stück">
            <input className="zahl konto-betrag-eingabe" inputMode="decimal" aria-label={`Stück ${z.w.name}`} placeholder="optional"
              value={z.stueckTextFeld} onChange={(e) => setStueck({ ...stueck, [z.w.kennung]: e.target.value.replace(/[^0-9,.]/g, '') })} />
          </Feld>
          {z.falsch && <div className="zeile klein rot">Bitte eine gültige Zahl eingeben.</div>}
        </Sektion>
      ))}
    </Sheet>
  )
}
