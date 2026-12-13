/** Wertpapier anlegen oder bearbeiten: Name, Art, ISIN, WKN, Handelswährung und Bestand von vor der App */
import { useState } from 'react'
import { Archive, ArchiveRestore, Trash } from 'lucide-react'
import { useDaten } from '../../daten/DatenKontext'
import type { Konto, Wertpapier, WertpapierArt } from '../../daten/modelle'
import { betragBereinigen, betragFuerFeld } from '../../logik/betrag'
import { ausIsoTag, isoTag, tagesAnfang } from '../../logik/datum'
import { ART_NAMEN, isinGueltig, neuesWertpapier, stueckAusText, stueckText } from '../../logik/depot'
import { centAusText } from '../../logik/geld'
import { Dialog } from '../../komponenten/Dialog'
import { Feld, Schalter, ZeilenKnopf } from '../../komponenten/Felder'
import { Sektion, Zeile } from '../../komponenten/Liste'
import { Sheet } from '../../komponenten/Sheet'

const ARTEN = Object.keys(ART_NAMEN) as WertpapierArt[]
const WAEHRUNGEN = ['EUR', 'USD', 'GBP', 'CHF', 'JPY', 'DKK', 'SEK', 'NOK', 'CAD', 'AUD', 'HKD']

export function WertpapierFormular({ depot, papier, schliessen, angelegt, geloescht }: {
  depot: Konto
  /** null = neues Wertpapier */
  papier: Wertpapier | null
  schliessen: () => void
  angelegt?: (w: Wertpapier) => void
  geloescht?: () => void
}) {
  const { bestand, wertpapiereSetzen, bewertungenSetzen } = useDaten()
  const alle = bestand.wertpapiere ?? []
  const heute = tagesAnfang(Date.now())

  const [name, setName] = useState(papier?.name ?? '')
  const [art, setArt] = useState<WertpapierArt>(papier?.art ?? 'etf')
  const [isin, setIsin] = useState(papier?.isin ?? '')
  const [wkn, setWkn] = useState(papier?.wkn ?? '')
  const [waehrung, setWaehrung] = useState(papier?.waehrung ?? 'EUR')
  const [vorherAn, setVorherAn] = useState(!!papier?.vorher)
  const [vorherText, setVorherText] = useState(papier?.vorher ? betragFuerFeld(papier.vorher.eingezahlt) : '')
  const [vorherStueck, setVorherStueck] = useState(papier?.vorher?.stueck ? stueckText(papier.vorher.stueck) : '')
  const [vorherDatum, setVorherDatum] = useState(papier?.vorher?.datum ?? heute)
  const [fragen, setFragen] = useState(false)

  const isinSauber = isin.replace(/\s/g, '').toUpperCase()
  const isinFalsch = isinSauber !== '' && !isinGueltig(isinSauber)
  const wknSauber = wkn.replace(/\s/g, '').toUpperCase()
  const wknFalsch = wknSauber !== '' && !/^[A-Z0-9]{6}$/.test(wknSauber)
  const vorherBetrag = centAusText(vorherText)
  const stueck = vorherStueck.trim() === '' ? null : stueckAusText(vorherStueck)
  const vorherFalsch = vorherAn && (vorherBetrag === null || (vorherStueck.trim() !== '' && stueck === null))
  const doppelt = isinSauber !== '' && alle.some((w) => w.depot === depot.kennung && w.isin === isinSauber && w.kennung !== papier?.kennung)
  const ungueltig = name.trim() === '' || isinFalsch || wknFalsch || vorherFalsch

  const benutzt = papier !== null && (
    bestand.buchungen.some((b) => b.wertpapier === papier.kennung) || bestand.auftraege.some((a) => a.wertpapier === papier.kennung))

  function speichern() {
    if (ungueltig) return
    const basis = papier ?? neuesWertpapier(depot.kennung, name, alle)
    const neu: Wertpapier = {
      ...basis,
      name: name.trim(),
      art,
      isin: isinSauber || null,
      wkn: wknSauber || null,
      waehrung,
      vorher: vorherAn && vorherBetrag !== null ? { eingezahlt: vorherBetrag, stueck, datum: tagesAnfang(vorherDatum) } : null,
    }
    void wertpapiereSetzen(papier ? alle.map((w) => (w.kennung === papier.kennung ? neu : w)) : [...alle, neu])
    if (!papier) angelegt?.(neu)
    schliessen()
  }

  function archivieren(an: boolean) {
    if (!papier) return
    void wertpapiereSetzen(alle.map((w) => (w.kennung === papier.kennung ? { ...w, archiviert: an } : w)))
    schliessen()
  }

  async function loeschen() {
    if (!papier) return
    await wertpapiereSetzen(alle.filter((w) => w.kennung !== papier.kennung))
    const bew = bestand.bewertungen ?? []
    if (bew.some((b) => b.wertpapier === papier.kennung)) await bewertungenSetzen(bew.filter((b) => b.wertpapier !== papier.kennung))
    geloescht?.()
    schliessen()
  }

  return (
    <Sheet titel={papier ? 'Wertpapier' : 'Neues Wertpapier'} offen schliessen={schliessen} aktion={{ text: 'Sichern', ausfuehren: speichern, deaktiviert: ungueltig }}>
      <Sektion fuss="Name so, wie du ihn wiedererkennst, z. B. „MSCI World“ oder „SAP“.">
        <Zeile>
          <input className="eingabe" aria-label="Name" placeholder="z. B. MSCI World" value={name} autoFocus={!papier} onChange={(e) => setName(e.target.value)} />
        </Zeile>
        <Feld titel="Art">
          <select value={art} aria-label="Art" onChange={(e) => setArt(e.target.value as WertpapierArt)}>
            {ARTEN.map((a) => <option key={a} value={a}>{ART_NAMEN[a]}</option>)}
          </select>
        </Feld>
      </Sektion>

      <Sektion
        titel="Kennung"
        fuss="Optional. Mit der ISIN erkennt der Kontoauszug-Import Käufe und Dividenden dieses Wertpapiers. Die Handelswährung ist nur zur Info – gebucht wird immer in Euro."
      >
        <Feld titel="ISIN">
          <input className="zahl rechts-eingabe" aria-label="ISIN" placeholder="z. B. IE00B4L5Y983" maxLength={14} autoCapitalize="characters" spellCheck={false}
            value={isin} onChange={(e) => setIsin(e.target.value.toUpperCase())} />
        </Feld>
        {isinFalsch && <div className="zeile klein rot">Diese ISIN stimmt nicht (12 Zeichen, die letzte ist eine Prüfziffer).</div>}
        {doppelt && <div className="zeile klein orange">Ein anderes Wertpapier in diesem Depot hat dieselbe ISIN.</div>}
        <Feld titel="WKN">
          <input className="zahl rechts-eingabe" aria-label="WKN" placeholder="z. B. A0RPWH" maxLength={6} autoCapitalize="characters" spellCheck={false}
            value={wkn} onChange={(e) => setWkn(e.target.value.toUpperCase())} />
        </Feld>
        {wknFalsch && <div className="zeile klein rot">Eine WKN hat 6 Zeichen.</div>}
        <Feld titel="Handelswährung">
          <select value={waehrung} aria-label="Handelswährung" onChange={(e) => setWaehrung(e.target.value)}>
            {[...new Set([...WAEHRUNGEN, waehrung])].map((w) => <option key={w} value={w}>{w}</option>)}
          </select>
        </Feld>
      </Sektion>

      <Sektion
        titel="Bestand von vor der App"
        fuss="Falls du schon vorher gekauft hast: wie viel bis zu diesem Tag insgesamt eingezahlt war (steht in S Broker als Einstandswert). Mit Stückzahl kann die App später den Einstand nach FIFO rechnen."
      >
        <Schalter titel="Schon vorher gekauft" an={vorherAn} setzen={setVorherAn} />
        {vorherAn && (
          <>
            <Feld titel="Eingezahlt">
              <span className="konto-betrag">
                <input className="zahl konto-betrag-eingabe" inputMode="decimal" placeholder="0,00" aria-label="Vorher eingezahlt"
                  value={vorherText} onChange={(e) => setVorherText(betragBereinigen(e.target.value))} />
                <span className="zweit">€</span>
              </span>
            </Feld>
            <Feld titel="Stück (optional)">
              <input className="zahl konto-betrag-eingabe" inputMode="decimal" placeholder="z. B. 12,5" aria-label="Vorher Stück"
                value={vorherStueck} onChange={(e) => setVorherStueck(e.target.value.replace(/[^0-9,.]/g, ''))} />
            </Feld>
            <Feld titel="Stand am">
              <input type="date" value={isoTag(vorherDatum)} max={isoTag(heute)}
                onChange={(e) => { const t = ausIsoTag(e.target.value); if (t !== null) setVorherDatum(Math.min(t, heute)) }} />
            </Feld>
          </>
        )}
      </Sektion>

      {papier && (
        <Sektion fuss={benutzt
          ? 'Archivierte Wertpapiere erscheinen nicht mehr in der Auswahl; ihre Buchungen bleiben. Löschen geht nur ohne Buchungen und Sparpläne.'
          : 'Löschen entfernt auch die eingetragenen Werte.'}>
          <ZeilenKnopf onClick={() => archivieren(!papier.archiviert)}>
            {papier.archiviert ? <><ArchiveRestore size={18} /> Wieder aktivieren</> : <><Archive size={18} /> Archivieren (verkauft)</>}
          </ZeilenKnopf>
          {!benutzt && <ZeilenKnopf art="rot-voll" onClick={() => setFragen(true)}><Trash size={18} /> Wertpapier löschen</ZeilenKnopf>}
        </Sektion>
      )}

      {fragen && papier && (
        <Dialog
          titel="Wertpapier löschen?"
          text={`„${papier.name}“ und seine eingetragenen Werte werden gelöscht.`}
          schliessen={() => setFragen(false)}
          knoepfe={[{ text: 'Löschen', destruktiv: true, ausfuehren: () => void loeschen() }]}
        />
      )}
    </Sheet>
  )
}
