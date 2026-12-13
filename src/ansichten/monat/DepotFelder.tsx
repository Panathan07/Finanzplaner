/** Depot-Angaben im Buchungsformular: Wertpapier, Stück und – beim Verkauf – Gewinn oder Verlust (alles optional) */
import { BetragFeld } from '../../komponenten/Eingaben'
import { Feld } from '../../komponenten/Felder'

/** Stück (bei Kauf/Verkauf mit Wertpapier) und Gewinn/Verlust laut Abrechnung (beim Verkauf) */
export function DepotFelder({ stueckZeigen, verkauf, stueck, setStueck, gewinn, setGewinn, verlust, setVerlust }: {
  stueckZeigen: boolean
  verkauf: boolean
  stueck: string
  setStueck: (t: string) => void
  gewinn: string
  setGewinn: (t: string) => void
  verlust: boolean
  setVerlust: (v: boolean) => void
}) {
  return (
    <>
      {stueckZeigen && (
        <Feld titel="Stück">
          <BetragFeld wert={stueck} setzen={setStueck} label="Stück" art="dezimal" einheit={null} placeholder="optional" />
        </Feld>
      )}
      {verkauf && (
        <Feld titel={
          <select className="feld-titel-wahl" value={verlust ? 'v' : 'g'} aria-label="Gewinn oder Verlust" onChange={(e) => setVerlust(e.target.value === 'v')}>
            <option value="g">Gewinn laut Abrechnung</option>
            <option value="v">Verlust laut Abrechnung</option>
          </select>
        }>
          <BetragFeld
            wert={gewinn} setzen={setGewinn} label="Gewinn laut Abrechnung" placeholder="optional"
            minus={verlust && gewinn !== ''} einheit={gewinn !== '' ? '€' : null}
          />
        </Feld>
      )}
    </>
  )
}
