import { ChevronRight } from 'lucide-react'
import { useDaten } from '../../daten/DatenKontext'
import type { Buchung } from '../../daten/modelle'
import { euro } from '../../logik/geld'
import { findeKategorie, Symbol } from '../../komponenten/KategorieSymbol'
import { Kopf, Sektion, Zeile } from '../../komponenten/Liste'
import { BuchungZeile } from './BuchungZeile'
import { kategorieSummen, prozent, type KategorieSumme } from '../../logik/monatHilfen'
import './monat.css'

const GRAU = '#8E8E93'

/**
 * Zeilen „Ausgaben nach Kategorie“ (in eine `Sektion` setzen): Symbol, Name, Summe, Anteil und Balken.
 * Mit `waehlen` sind die Zeilen antippbar (→ `KategorieDetail`).
 */
export function KategorieUebersicht({ ausgaben, waehlen }: { ausgaben: readonly Buchung[]; waehlen?: (s: KategorieSumme) => void }) {
  const { bestand } = useDaten()
  const summen = kategorieSummen(ausgaben)
  const gesamt = summen.reduce((s, x) => s + x.betrag, 0)

  return (
    <>
      {summen.map((s) => {
        const anteil = gesamt > 0 ? s.betrag / gesamt : 0
        const kat = findeKategorie(bestand.kategorien, s.kategorie, 'Ausgabe')
        const farbe = kat?.farbe ?? GRAU
        const inhalt = (
          <div className="kat-zeile">
            <div className="kat-oben">
              <span className="kat-symbol" style={{ color: farbe }}><Symbol name={kat?.symbol ?? 'circle-help'} groesse={18} /></span>
              <span className="wachsen abschneiden">{s.kategorie}</span>
              <span className="zahl">{euro(s.betrag)}</span>
              <span className="klein zweit zahl kat-anteil">{prozent(anteil)}</span>
              {waehlen && <ChevronRight size={16} className="zweit kat-pfeil" />}
            </div>
            <div className="balken"><div className="balken-fuellung" style={{ width: `${anteil * 100}%`, background: farbe }} /></div>
          </div>
        )
        return (
          <Zeile key={s.kategorie} onClick={waehlen ? () => waehlen(s) : undefined}>
            {inhalt}
          </Zeile>
        )
      })}
    </>
  )
}

/** Alle Buchungen einer Kategorie (z. B. im gewählten Monat) als Unterseite mit ‹ Zurück */
export function KategorieDetail({ summe, zurueck, zurueckText }: { summe: KategorieSumme; zurueck: () => void; zurueckText?: string }) {
  return (
    <div className="seite-hinein">
      <Kopf titel={summe.kategorie} zurueck={{ text: zurueckText, ausfuehren: zurueck }} />
      <Sektion>
        <Zeile><span className="wachsen">Summe</span><span className="zweit zahl">{euro(summe.betrag)}</span></Zeile>
        <Zeile><span className="wachsen">Anzahl Buchungen</span><span className="zweit zahl">{summe.buchungen.length}</span></Zeile>
      </Sektion>
      <Sektion titel="Buchungen">
        {summe.buchungen.map((b) => (
          <Zeile key={b.kennung}><BuchungZeile buchung={b} /></Zeile>
        ))}
      </Sektion>
    </div>
  )
}

export type { KategorieSumme }
