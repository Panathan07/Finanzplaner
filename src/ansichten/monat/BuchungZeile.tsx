import { Repeat } from 'lucide-react'
import { useDaten } from '../../daten/DatenKontext'
import { anzeigeTitel, GIROKONTO, istWiederkehrend, kontoVon, type Buchung, type Konto } from '../../daten/modelle'
import { kontoName } from '../../logik/konten'
import { betragFarbe, betragMitVorzeichen, umbuchungZiel } from '../../logik/planungHilfen'
import { rhythmusText, type GeplanterTermin } from '../../logik/planer'
import { KategorieSymbol, Symbol, symbolFuer } from '../../komponenten/KategorieSymbol'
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
/** Zweite Zeile: Kategorie (bzw. „Girokonto → Tagesgeld“), bei anderen Konten als dem Girokonto mit Kontoname */
function unterzeile(b: Buchung, konten: readonly Konto[]): string {
  const ziel = umbuchungZiel(b, konten)
  if (ziel) return ziel
  return kontoVon(b) === GIROKONTO ? b.kategorie : `${b.kategorie} · ${kontoName(b.konto, konten)}`
}

export function BuchungZeile({ buchung, zeigeDatum = true }: { buchung: Buchung; zeigeDatum?: boolean }) {
  const { bestand } = useDaten()
  const kat = symbolFuer(bestand.kategorien, buchung)
  const text = unterzeile(buchung, bestand.konten)
  return (
    <div className="buchung-zeile">
      <KategorieSymbol kategorie={kat} />
      <div className="wachsen">
        <div className="buchung-titel">
          <span className="abschneiden">{anzeigeTitel(buchung)}</span>
          {istWiederkehrend(buchung) && <Repeat size={11} className="zweit" aria-label="wiederkehrend" />}
        </div>
        <div className="klein zweit abschneiden">
          {zeigeDatum ? `${text} · ${kurzTag(buchung.datum)}` : text}
        </div>
      </div>
      <span className={`zahl buchung-betrag ${betragFarbe(buchung)}`}>{betragMitVorzeichen(buchung)}</span>
    </div>
  )
}

/** Geplanter, noch nicht eingetragener Termin eines Dauerauftrags (gestricheltes Symbol, blasser Betrag) */
export function GeplantZeile({ termin }: { termin: GeplanterTermin }) {
  const { bestand } = useDaten()
  const a = termin.auftrag
  const kat = symbolFuer(bestand.kategorien, a)
  const farbe = kat?.farbe ?? GRAU
  const ziel = umbuchungZiel(a, bestand.konten)
  const tag = new Date(termin.datum).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })
  return (
    <div className="buchung-zeile">
      <span className="kategorie-symbol monat-geplant-symbol" style={{ width: 36, height: 36, background: `${farbe}1A`, color: farbe, borderColor: `${farbe}66` }}>
        <Symbol name={kat?.symbol ?? 'circle-help'} groesse={18} />
      </span>
      <div className="wachsen">
        <div className="abschneiden">{anzeigeTitel(a)}</div>
        <div className="klein zweit abschneiden">{`${tag} · ${ziel ?? rhythmusText(a)}`}</div>
      </div>
      <span className={`zahl buchung-betrag blass ${betragFarbe(a)}`}>{betragMitVorzeichen(a)}</span>
    </div>
  )
}
