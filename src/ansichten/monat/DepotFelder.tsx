/** Depot-Angaben im Buchungsformular: Wertpapier, Stück und – beim Verkauf – Gewinn oder Verlust (alles optional) */
import { betragBereinigen } from '../../logik/betrag'
import { Feld } from '../../komponenten/Felder'

export function WertpapierWahl({ papiere, wert, setzen, leer = 'Ohne Zuordnung' }: {
  papiere: { kennung: string; name: string }[]
  wert: string | null
  setzen: (w: string | null) => void
  leer?: string
}) {
  return (
    <Feld titel="Wertpapier">
      <select value={wert ?? ''} aria-label="Wertpapier" onChange={(e) => setzen(e.target.value || null)}>
        <option value="">{leer}</option>
        {papiere.map((w) => <option key={w.kennung} value={w.kennung}>{w.name}</option>)}
      </select>
    </Feld>
  )
}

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
          <input className="zahl feld-zahl" inputMode="decimal" placeholder="optional" aria-label="Stück"
            value={stueck} onChange={(e) => setStueck(e.target.value.replace(/[^0-9,.]/g, ''))} />
        </Feld>
      )}
      {verkauf && (
        <Feld titel={
          <select className="feld-titel-wahl" value={verlust ? 'v' : 'g'} aria-label="Gewinn oder Verlust" onChange={(e) => setVerlust(e.target.value === 'v')}>
            <option value="g">Gewinn laut Abrechnung</option>
            <option value="v">Verlust laut Abrechnung</option>
          </select>
        }>
          <span className="konto-betrag">
            {verlust && gewinn !== '' && <span className="rot">−</span>}
            <input className="zahl feld-zahl" inputMode="decimal" placeholder="optional" aria-label="Gewinn laut Abrechnung"
              value={gewinn} onChange={(e) => setGewinn(betragBereinigen(e.target.value))} />
            {gewinn !== '' && <span className="zweit">€</span>}
          </span>
        </Feld>
      )}
    </>
  )
}
