/**
 * Kategorie anlegen / bearbeiten – entspricht `KategorieFormView` in EinstellungenView.swift.
 * Name, Farbe (Palette + eigene Farbe), Symbol mit deutscher Suche, Löschen.
 *
 * Kann auch von anderen Ansichten benutzt werden („Neue Kategorie …“ in Formularen):
 * `gespeichert` wird nach dem Anlegen mit dem neuen Namen aufgerufen.
 */
import { useMemo, useState, type ReactNode } from 'react'
import { CircleX, Search } from 'lucide-react'
import { useDaten } from '../../daten/DatenKontext'
import { FALLBACK, type BuchungsTyp, type Kategorie } from '../../daten/modelle'
import { FARBEN, FARBPALETTE } from '../../logik/kategorien'
import { anzahlDeutsch, anzahlGesamt, symbolExistiert, symbolSuchen } from '../../logik/symbolKatalog'
import { Sheet } from '../../komponenten/Sheet'
import { Dialog } from '../../komponenten/Dialog'
import { Sektion, Zeile } from '../../komponenten/Liste'
import { Feld, ZeilenKnopf } from '../../komponenten/Felder'
import { KategorieSymbol, Symbol } from '../../komponenten/KategorieSymbol'
import {
  farbenGleich, kategorieLoeschen, kategorieSpeichern, nameDoppelt, sauber, umbenennen,
} from '../../anwendung/kategorien'
import './einstellungen.css'

const ANFANG_SICHTBAR = 60

export function KategorieForm({
  kategorie, typ, schliessen, gespeichert,
}: {
  /** null = neue Kategorie */
  kategorie: Kategorie | null
  typ: BuchungsTyp
  schliessen: () => void
  gespeichert?: (name: string) => void
}) {
  const { bestand, kategorienSetzen, buchungenSichern, auftraegeSichern, vorlagenSichern } = useDaten()
  const alle = bestand.kategorien

  const [name, setName] = useState(kategorie?.name ?? '')
  const [symbol, setSymbol] = useState(kategorie?.symbol ?? 'tag')
  const [farbe, setFarbe] = useState(kategorie?.farbe ?? FARBEN.blau)
  const [suchtext, setSuchtext] = useState('')
  const [sichtbar, setSichtbar] = useState(ANFANG_SICHTBAR)   // wie viele Symbole gerade angezeigt werden
  const [loeschenFragen, setLoeschenFragen] = useState(false)

  const sauberName = sauber(name)
  const istFallback = kategorie?.name === FALLBACK
  const doppelt = nameDoppelt(alle, typ, sauberName, kategorie?.id)

  /** Suchergebnisse (beste zuerst). Ein exakter Lucide-Name wird zusätzlich ganz vorne angezeigt. */
  const ergebnisse = useMemo(() => {
    const liste = symbolSuchen(suchtext)
    const roh = suchtext.trim().toLowerCase()
    if (roh !== '' && !liste.includes(roh) && symbolExistiert(roh)) return [roh, ...liste]
    return liste
  }, [suchtext])

  const angezeigt = ergebnisse.slice(0, sichtbar)

  /** Vorschläge passend zum eingegebenen Namen (z. B. „Restaurant“ → Besteck) */
  const vorschlaege = useMemo(() => {
    if (sauberName === '' || suchtext !== '') return []
    const treffer = symbolSuchen(sauberName)
    return treffer.length === anzahlGesamt() ? [] : treffer.slice(0, 12)
  }, [sauberName, suchtext])

  const deutsch = anzahlDeutsch()
  const weitere = anzahlGesamt() - deutsch
  const symbolHinweis =
    'Suche auf Deutsch oder Englisch, z. B. „Tanken“, „Haustier“ oder „Abo“. ' +
    `${deutsch} Symbole haben deutsche Suchbegriffe` +
    (weitere > 0 ? `, dazu ${weitere} weitere aus Lucide mit englischen Begriffen. ` : '. ') +
    'Du kannst auch direkt den Namen eines Lucide-Symbols eingeben.'

  function suchen(text: string) {
    setSuchtext(text)
    setSichtbar(ANFANG_SICHTBAR)
  }

  /** Geänderte Buchungen, Daueraufträge und Vorlagen sichern */
  async function namenUebertragen(alt: string, neu: string) {
    const u = umbenennen(bestand, typ, alt, neu)
    if (u.buchungen.length > 0) await buchungenSichern(u.buchungen)
    if (u.auftraege.length > 0) await auftraegeSichern(u.auftraege)
    if (u.vorlagen.length > 0) await vorlagenSichern(u.vorlagen)
  }

  function speichern() {
    if (sauberName === '' || doppelt) return
    const r = kategorieSpeichern(alle, kategorie, typ, { name: sauberName, symbol, farbe })
    const fertig = (async () => {
      await kategorienSetzen(r.liste)
      if (r.umbenannt) await namenUebertragen(r.umbenannt.alt, r.umbenannt.neu)
    })()
    fertig.catch((e) => console.error('Kategorie sichern fehlgeschlagen', e))
    if (!kategorie) gespeichert?.(sauberName)
    schliessen()
  }

  function loeschen() {
    if (!kategorie || istFallback) return
    const fertig = (async () => {
      await namenUebertragen(kategorie.name, FALLBACK)
      await kategorienSetzen(kategorieLoeschen(alle, kategorie.id))
    })()
    fertig.catch((e) => console.error('Kategorie löschen fehlgeschlagen', e))
    schliessen()
  }

  function symbolGitter(liste: string[]) {
    return (
      <div className="einst-symbole">
        {liste.map((s) => {
          const gewaehlt = s === symbol
          return (
            <button
              key={s}
              type="button"
              className={`einst-symbol${gewaehlt ? ' gewaehlt' : ''}`}
              style={gewaehlt ? { color: farbe, background: `${farbe}33` } : undefined}
              title={s}
              aria-label={s}
              aria-pressed={gewaehlt}
              onClick={() => setSymbol(s)}
            >
              <Symbol name={s} groesse={22} />
            </button>
          )
        })}
      </div>
    )
  }

  let nameFuss: ReactNode = undefined
  if (istFallback) {
    nameFuss = `„${FALLBACK}“ ist die Auffang-Kategorie und kann nicht umbenannt oder gelöscht werden. Farbe und Symbol kannst du ändern.`
  } else if (doppelt) {
    nameFuss = <span className="rot">Diesen Namen gibt es schon.</span>
  } else if (kategorie) {
    nameFuss = 'Beim Umbenennen werden alle Buchungen, Daueraufträge und Vorlagen mit umbenannt.'
  }

  return (
    <>
      <Sheet
        titel={kategorie ? 'Kategorie bearbeiten' : 'Neue Kategorie'}
        offen
        schliessen={loeschenFragen ? () => {} : schliessen}
        aktion={{ text: 'Sichern', ausfuehren: speichern, deaktiviert: sauberName === '' || doppelt }}
      >
        {/* Vorschau */}
        <Sektion>
          <div className="einst-vorschau">
            <KategorieSymbol kategorie={{ symbol, farbe }} groesse={68} />
            <strong>{sauberName === '' ? 'Neue Kategorie' : sauberName}</strong>
            <span className="zweit klein">{typ === 'Einnahme' ? 'Einnahme' : 'Ausgabe'}</span>
          </div>
        </Sektion>

        <Sektion fuss={nameFuss}>
          <Zeile>
            <input
              className="eingabe"
              aria-label="Name"
              placeholder="Name, z. B. Restaurant"
              value={name}
              disabled={istFallback}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') speichern() }}
              autoFocus={!kategorie}
            />
          </Zeile>
        </Sektion>

        <Sektion titel="Farbe">
          <div className="einst-farben">
            {FARBPALETTE.map((f) => (
              <button
                key={f}
                type="button"
                className={`einst-farbe${farbenGleich(f, farbe) ? ' gewaehlt' : ''}`}
                style={{ background: f }}
                aria-label={`Farbe ${f}`}
                aria-pressed={farbenGleich(f, farbe)}
                onClick={() => setFarbe(f)}
              />
            ))}
          </div>
          <Feld titel="Eigene Farbe">
            <input
              type="color"
              className="einst-farbwahl"
              value={farbe.toLowerCase()}
              onChange={(e) => setFarbe(e.target.value.toUpperCase())}
            />
          </Feld>
        </Sektion>

        {/* Vorschläge passend zum Namen */}
        {vorschlaege.length > 0 && (
          <Sektion titel={`Passend zu „${sauberName}“`}>
            {symbolGitter(vorschlaege)}
          </Sektion>
        )}

        {/* Suche + alle Symbole */}
        <Sektion
          titel={suchtext === '' ? `Symbol – ${anzahlGesamt()} verfügbar` : `Symbol – ${ergebnisse.length} Treffer`}
          fuss={symbolHinweis}
        >
          <Zeile>
            <Search size={18} className="zweit" aria-hidden />
            <input
              className="eingabe"
              type="search"
              aria-label="Symbol suchen"
              placeholder="Suchen, z. B. Essen, Auto, Sport"
              value={suchtext}
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              onChange={(e) => suchen(e.target.value)}
            />
            {suchtext !== '' && (
              <button type="button" className="zweit einst-leeren" aria-label="Suche löschen" onClick={() => suchen('')}>
                <CircleX size={18} />
              </button>
            )}
          </Zeile>

          {ergebnisse.length === 0 ? (
            <Zeile><span className="zweit">Kein passendes Symbol gefunden – versuch ein anderes Wort.</span></Zeile>
          ) : (
            <>
              {symbolGitter(angezeigt)}
              {angezeigt.length < ergebnisse.length && (
                <ZeilenKnopf onClick={() => setSichtbar(sichtbar + 120)}>
                  Weitere anzeigen (noch {ergebnisse.length - angezeigt.length})
                </ZeilenKnopf>
              )}
            </>
          )}
        </Sektion>

        {kategorie && !istFallback && (
          <Sektion fuss={`Buchungen, Daueraufträge und Vorlagen dieser Kategorie werden zu „${FALLBACK}“ verschoben.`}>
            <ZeilenKnopf art="rot" onClick={() => setLoeschenFragen(true)}>Kategorie löschen</ZeilenKnopf>
          </Sektion>
        )}
      </Sheet>

      {loeschenFragen && kategorie && (
        <Dialog
          titel={`„${kategorie.name}“ löschen?`}
          text={`Betroffene Buchungen, Daueraufträge und Vorlagen landen in „${FALLBACK}“.`}
          knoepfe={[{ text: 'Löschen', destruktiv: true, ausfuehren: loeschen }]}
          schliessen={() => setLoeschenFragen(false)}
        />
      )}
    </>
  )
}
