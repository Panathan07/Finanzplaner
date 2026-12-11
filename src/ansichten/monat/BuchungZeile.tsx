import { Repeat } from 'lucide-react'
import { useDaten } from '../../daten/DatenKontext'
import { anzeigeTitel, istWiederkehrend, type Buchung } from '../../daten/modelle'
import { euro } from '../../logik/geld'
import { rhythmusText, type GeplanterTermin } from '../../logik/planer'
import { findeKategorie, KategorieSymbol, Symbol } from '../../komponenten/KategorieSymbol'
import './monat.css'

const GRAU = '#8E8E93'

/** „2. Dez.“ */
function kurzTag(t: number): string {
  return new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })
}

/**
 * Inhalt einer Buchungszeile: Kategorie-Symbol, Bezeichnung (⟳ bei wiederkehrend), Kategorie (· Datum)
 * und Betrag (grün = Einnahme, rot = Ausgabe). Gehört in eine `.zeile`.
 */
export function BuchungZeile({ buchung, zeigeDatum = true }: { buchung: Buchung; zeigeDatum?: boolean }) {
  const { bestand } = useDaten()
  const kat = findeKategorie(bestand.kategorien, buchung.kategorie, buchung.typ)
  return (
    <div className="buchung-zeile">
      <KategorieSymbol kategorie={kat} />
      <div className="wachsen">
        <div className="buchung-titel">
          <span className="abschneiden">{anzeigeTitel(buchung)}</span>
          {istWiederkehrend(buchung) && <Repeat size={11} className="zweit" aria-label="wiederkehrend" />}
        </div>
        <div className="klein zweit abschneiden">
          {zeigeDatum ? `${buchung.kategorie} · ${kurzTag(buchung.datum)}` : buchung.kategorie}
        </div>
      </div>
      <span className={`zahl buchung-betrag ${buchung.typ === 'Einnahme' ? 'gruen' : 'rot'}`}>
        {(buchung.typ === 'Einnahme' ? '+ ' : '− ') + euro(buchung.betrag)}
      </span>
    </div>
  )
}

/** Geplanter, noch nicht eingetragener Termin eines Dauerauftrags (gestricheltes Symbol, blasser Betrag) */
export function GeplantZeile({ termin }: { termin: GeplanterTermin }) {
  const { bestand } = useDaten()
  const a = termin.auftrag
  const kat = findeKategorie(bestand.kategorien, a.kategorie, a.typ)
  const farbe = kat?.farbe ?? GRAU
  const tag = new Date(termin.datum).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })
  return (
    <div className="buchung-zeile">
      <span className="kategorie-symbol monat-geplant-symbol" style={{ width: 36, height: 36, background: `${farbe}1A`, color: farbe, borderColor: `${farbe}66` }}>
        <Symbol name={kat?.symbol ?? 'circle-help'} groesse={18} />
      </span>
      <div className="wachsen">
        <div className="abschneiden">{anzeigeTitel(a)}</div>
        <div className="klein zweit abschneiden">{`${tag} · ${rhythmusText(a)}`}</div>
      </div>
      <span className={`zahl buchung-betrag blass ${a.typ === 'Einnahme' ? 'gruen' : 'rot'}`}>
        {(a.typ === 'Einnahme' ? '+ ' : '− ') + euro(a.betrag)}
      </span>
    </div>
  )
}
