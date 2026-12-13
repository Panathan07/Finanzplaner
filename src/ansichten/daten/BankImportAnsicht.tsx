import { useMemo, useState } from 'react'
import type { BuchungsTyp } from '../../daten/modelle'
import { euro } from '../../logik/geld'
import { normalisiert } from '../../logik/vorschlag'
import type { BankVorschau, Posten, Sicherheit, Status } from '../../logik/bank/zuordnen'
import { findeKategorie, KategorieSymbol } from '../../komponenten/KategorieSymbol'
import { Schalter } from '../../komponenten/Felder'
import { Sektion } from '../../komponenten/Liste'
import { Sheet } from '../../komponenten/Sheet'

const tagKurz = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' })
const datumKurz = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
const monatLang = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' })

const SICHERHEIT: Record<Sicherheit, string> = { sicher: 'sicher', wahrscheinlich: 'wahrscheinlich', pruefen: 'bitte prüfen' }
const STATUS: Record<Exclude<Status, 'neu'>, string> = { doppelt: 'schon vorhanden', dauerauftrag: 'Dauerauftrag', aehnlich: 'ähnlich' }

/**
 * Vorschau eines Sparkasse-Exports: jede Zeile an-/abwählbar, Kategorie änderbar.
 * Eine geänderte Kategorie gilt für alle Zeilen mit derselben Bezeichnung.
 */
export function BankImportAnsicht({ vorschau, schliessen, uebernehmen }: {
  vorschau: BankVorschau
  schliessen: () => void
  uebernehmen: (posten: Posten[]) => void
}) {
  const [posten, setPosten] = useState(vorschau.posten)
  const [nurPruefen, setNurPruefen] = useState(false)

  const aktiv = posten.filter((p) => p.aktiv).length
  const zaehlen = (s: Status) => posten.filter((p) => p.status === s).length
  const zuPruefen = posten.filter((p) => p.aktiv && p.sicherheit === 'pruefen').length

  const zusammenfassung = [
    vorschau.von !== null && vorschau.bis !== null ? `${datumKurz.format(vorschau.von)} – ${datumKurz.format(vorschau.bis)}` : null,
    `${posten.length} Umsätze gelesen`,
    zaehlen('neu') > 0 ? `${zaehlen('neu')} neu` : null,
    zaehlen('doppelt') > 0 ? `${zaehlen('doppelt')} schon vorhanden` : null,
    zaehlen('dauerauftrag') > 0 ? `${zaehlen('dauerauftrag')} über Dauerauftrag eingetragen` : null,
    zaehlen('aehnlich') > 0 ? `${zaehlen('aehnlich')} ähnlich – bitte ansehen` : null,
  ].filter(Boolean).join(' · ')

  const hinweise: string[] = []
  if (vorschau.neueKategorien.length > 0) {
    hinweise.push(`Neu angelegt werden die Kategorien ${vorschau.neueKategorien.map((k) => `„${k.name}“`).join(', ')}.`)
  }
  if (vorschau.vorgemerkt > 0) hinweise.push(`${vorschau.vorgemerkt} vorgemerkte Umsätze ausgelassen (kommen beim nächsten Export gebucht).`)
  if (vorschau.fremdwaehrung > 0) hinweise.push(`${vorschau.fremdwaehrung} Umsätze in fremder Währung ausgelassen.`)
  if (vorschau.fehlerhafteZeilen.length > 0) hinweise.push(`Nicht lesbar: Zeile ${vorschau.fehlerhafteZeilen.slice(0, 10).join(', ')}${vorschau.fehlerhafteZeilen.length > 10 ? ' …' : ''}.`)
  hinweise.push('Kontonummern, IBAN, BIC, Referenzen und Kartendaten werden nicht übernommen.')

  // Nach Monat gruppiert, neueste zuerst
  const gruppen = useMemo(() => {
    const sichtbar = nurPruefen ? posten.filter((p) => p.sicherheit === 'pruefen' || p.status === 'aehnlich') : posten
    const map = new Map<string, Posten[]>()
    for (const p of [...sichtbar].reverse()) {
      const d = new Date(p.buchung.datum)
      const schluessel = `${d.getFullYear()}-${d.getMonth()}`
      const liste = map.get(schluessel) ?? []
      liste.push(p)
      map.set(schluessel, liste)
    }
    return [...map.values()]
  }, [posten, nurPruefen])

  function umschalten(nr: number) {
    setPosten((alt) => alt.map((p) => (p.nr === nr ? { ...p, aktiv: !p.aktiv } : p)))
  }

  /** Neue Kategorie für diese Zeile und alle mit derselben Bezeichnung (und demselben Typ) */
  function kategorieSetzen(ziel: Posten, kategorie: string) {
    const titel = normalisiert(ziel.buchung.titel)
    setPosten((alt) => alt.map((p) =>
      p.nr === ziel.nr || (p.buchung.typ === ziel.buchung.typ && normalisiert(p.buchung.titel) === titel)
        ? { ...p, sicherheit: 'sicher', buchung: { ...p.buchung, kategorie } }
        : p))
  }

  const optionen = (typ: BuchungsTyp) => vorschau.kategorien.filter((k) => k.typ === typ).map((k) => k.name)

  return (
    <Sheet
      titel="Kontoauszug"
      offen
      schliessen={schliessen}
      aktion={{ text: 'Übernehmen', deaktiviert: aktiv === 0, ausfuehren: () => uebernehmen(posten) }}
    >
      <div className="daten bank">
        <Sektion fuss={hinweise.join('\n')}>
          <div className="zeile klein-text">{zusammenfassung}</div>
          <Schalter titel={`Nur „bitte prüfen“ zeigen${zuPruefen > 0 ? ` (${zuPruefen})` : ''}`} an={nurPruefen} setzen={setNurPruefen} />
        </Sektion>

        {gruppen.length === 0 && (
          <Sektion><div className="zeile zweit">Nichts zu prüfen.</div></Sektion>
        )}

        {gruppen.map((liste) => (
          <Sektion key={liste[0].nr} titel={monatLang.format(liste[0].buchung.datum)}>
            {liste.map((p) => {
              const b = p.buchung
              const kat = findeKategorie(vorschau.kategorien, b.kategorie, b.typ)
              const opt = optionen(b.typ)
              if (!opt.includes(b.kategorie)) opt.push(b.kategorie)
              return (
                <div key={p.nr} className={`zeile bank-zeile${p.aktiv ? '' : ' bank-aus'}`}>
                  <input
                    type="checkbox"
                    className="bank-haken"
                    checked={p.aktiv}
                    onChange={() => umschalten(p.nr)}
                    aria-label={`${b.titel} übernehmen`}
                  />
                  <div className="bank-mitte">
                    <div className="bank-oben">
                      <span className="bank-titel">{b.titel}</span>
                      <span className={`bank-betrag ${b.typ === 'Einnahme' ? 'bank-plus' : ''}`}>
                        {b.typ === 'Einnahme' ? '+' : '−'}{euro(b.betrag)}
                      </span>
                    </div>
                    <div className="bank-unter">
                      {tagKurz.format(b.datum)}{b.notiz ? ` · ${b.notiz}` : ''}
                    </div>
                    <div className="bank-kategorie">
                      <KategorieSymbol kategorie={kat} groesse={22} />
                      <select value={b.kategorie} aria-label="Kategorie" onChange={(e) => kategorieSetzen(p, e.target.value)}>
                        {opt.map((k) => <option key={k} value={k}>{k}</option>)}
                      </select>
                      {p.status === 'neu'
                        ? <span className={`marke bank-${p.sicherheit}`}>{SICHERHEIT[p.sicherheit]}</span>
                        : <span className={`marke bank-${p.status}`}>{STATUS[p.status]}</span>}
                    </div>
                    {p.hinweis && <div className="bank-hinweis">{p.hinweis}</div>}
                  </div>
                </div>
              )
            })}
          </Sektion>
        ))}
      </div>
    </Sheet>
  )
}
