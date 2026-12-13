/** Konto anlegen oder bearbeiten: Art, Name, Kontostand (am Datum), Zinssatz und Sparziel */
import { useMemo, useState } from 'react'
import { Archive, ArchiveRestore, Trash } from 'lucide-react'
import { useDaten } from '../../daten/DatenKontext'
import { BARGELD, GIROKONTO, istUmbuchung, kontoVon, type Konto, type KontoArt } from '../../daten/modelle'
import { betragBereinigen, betragFuerFeld } from '../../logik/betrag'
import { ausIsoTag, isoTag, tagesAnfang } from '../../logik/datum'
import { centAusText, type Cent } from '../../logik/geld'
import { ART_TITEL, kontostand, mitStand, neuesKonto } from '../../logik/konten'
import { Dialog } from '../../komponenten/Dialog'
import { Feld, Schalter, Segmente, ZeilenKnopf } from '../../komponenten/Felder'
import { Sektion, Zeile } from '../../komponenten/Liste'
import { Sheet } from '../../komponenten/Sheet'

/** „0“, „12,50“ → Cent (auch 0); leer oder ungültig → null */
export function standAusText(text: string): Cent | null {
  if (text.trim() === '') return null
  if (/^0*(,0*)?$/.test(text.trim())) return 0
  return centAusText(text)
}

/** „2,75“ → 275 Basispunkte; leer → null */
function zinsAusText(text: string): number | null {
  const t = text.trim().replace(',', '.')
  if (t === '' || !/^\d{0,2}(\.\d{0,2})?$/.test(t)) return null
  return Math.round(Number(t) * 100)
}

const zinsText = (bp: number | null) => (bp === null ? '' : (bp / 100).toLocaleString('de-DE', { maximumFractionDigits: 2 }))

export function KontoFormular({ konto, art: startArt, schliessen, angelegt }: {
  /** null = neues Konto */
  konto: Konto | null
  art?: KontoArt
  schliessen: () => void
  angelegt?: (k: Konto) => void
}) {
  const { bestand, kontenSetzen } = useDaten()
  const vorhanden = bestand.konten
  const moeglicheArten: KontoArt[] = useMemo(() => (['giro', 'tagesgeld', 'bar', 'depot'] as KontoArt[]).filter((a) =>
    (a !== 'giro' || !vorhanden.some((k) => k.kennung === GIROKONTO)) && (a !== 'bar' || !vorhanden.some((k) => k.kennung === BARGELD))),
  [vorhanden])

  const [art, setArt] = useState<KontoArt>(konto?.art ?? startArt ?? moeglicheArten.find((a) => a === 'tagesgeld') ?? moeglicheArten[0] ?? 'tagesgeld')
  const [name, setName] = useState(konto?.name ?? '')
  const heute = tagesAnfang(Date.now())
  // Stand: beim Bearbeiten der heutige Stand (aus den Buchungen gerechnet)
  const standHeute = konto ? kontostand(konto, bestand.buchungen, Date.now()) : null
  const [standText, setStandText] = useState(standHeute === null ? '' : betragFuerFeld(Math.abs(standHeute)))
  const [minus, setMinus] = useState((standHeute ?? 0) < 0)
  const [standDatum, setStandDatum] = useState(heute)
  const [zins, setZins] = useState(zinsText(konto?.zinssatz ?? null))
  const [zielAn, setZielAn] = useState(!!konto?.ziel)
  const [zielText, setZielText] = useState(konto?.ziel ? betragFuerFeld(konto.ziel.betrag) : '')
  const [zielDatumAn, setZielDatumAn] = useState(konto?.ziel?.datum != null)
  const [zielDatum, setZielDatum] = useState(konto?.ziel?.datum ?? new Date(new Date().getFullYear() + 1, 5, 30).getTime())
  const [fragen, setFragen] = useState<'loeschen' | null>(null)

  const stand = standAusText(standText)
  const zinssatz = zinsAusText(zins)
  const zielBetrag = centAusText(zielText)
  const ungueltig = (standText !== '' && stand === null) || (zins !== '' && zinssatz === null) || (zielAn && zielBetrag === null)
  const benutzt = konto ? bestand.buchungen.some((b) => kontoVon(b) === konto.kennung || (istUmbuchung(b) && b.gegenkonto === konto.kennung))
    || bestand.auftraege.some((a) => kontoVon(a) === konto.kennung || a.gegenkonto === konto.kennung)
    || (bestand.wertpapiere ?? []).some((w) => w.depot === konto.kennung) : false

  function speichern() {
    if (ungueltig) return
    const basis = konto ?? neuesKonto(art, name)
    let neu: Konto = {
      ...basis,
      name: name.trim() || ART_TITEL[art],
      zinssatz: art === 'tagesgeld' ? zinssatz : basis.zinssatz,
      ziel: zielAn && zielBetrag !== null ? { betrag: zielBetrag, datum: zielDatumAn ? tagesAnfang(zielDatum) : null } : null,
    }
    // Stand nur übernehmen, wenn er eingegeben bzw. geändert wurde
    if (stand !== null) {
      const wert = minus ? -stand : stand
      const unveraendert = konto !== null && standHeute === wert && standDatum === heute
      if (!unveraendert) neu = mitStand(neu, wert, standDatum, bestand.buchungen)
    } else if (standText === '' && konto?.startDatum != null && standHeute !== null) {
      // Feld geleert → Stand nicht mehr bekannt
      neu = { ...neu, startDatum: null }
    }
    // Das Girokonto kann noch als Vorlage ohne Eintrag kommen → dann neu anlegen
    const gespeichert = konto !== null && vorhanden.some((k) => k.kennung === konto.kennung)
    const liste = gespeichert ? vorhanden.map((k) => (k.kennung === konto.kennung ? neu : k)) : [...vorhanden, neu]
    void kontenSetzen(liste)
    angelegt?.(neu)
    schliessen()
  }

  function archivieren(an: boolean) {
    if (!konto) return
    void kontenSetzen(vorhanden.map((k) => (k.kennung === konto.kennung ? { ...k, archiviert: an } : k)))
    schliessen()
  }

  function nummerVergessen() {
    if (!konto) return
    void kontenSetzen(vorhanden.map((k) => (k.kennung === konto.kennung ? { ...k, erkennung: [] } : k)))
    schliessen()
  }

  function loeschen() {
    if (!konto) return
    void kontenSetzen(vorhanden.filter((k) => k.kennung !== konto.kennung))
    schliessen()
  }


  return (
    <Sheet titel={konto ? 'Konto' : 'Neues Konto'} offen schliessen={schliessen} aktion={{ text: 'Sichern', ausfuehren: speichern, deaktiviert: ungueltig }}>
      {!konto && moeglicheArten.length > 1 && (
        <Sektion fuss={art === 'depot' ? 'Ein Depot zeigt, wie viel Geld in Aktien und ETFs geht und was zurückkommt. Den ungefähren Wert trägst du ab und zu aus deinem Broker (z. B. S Broker) ein – kein Ersatz für den Broker.' : undefined}>
          <Zeile><Segmente werte={moeglicheArten} wert={art} setzen={setArt} titel={(a) => ART_TITEL[a]} /></Zeile>
        </Sektion>
      )}

      <Sektion>
        <Zeile>
          <input className="eingabe" aria-label="Name" placeholder={ART_TITEL[art]} value={name} onChange={(e) => setName(e.target.value)} />
        </Zeile>
      </Sektion>

      {art !== 'depot' && <Sektion
        titel="Kontostand"
        fuss={art === 'bar'
          ? 'Wie viel Bargeld du gerade hast. Abhebungen kommen als Umbuchung vom Girokonto dazu, Barzahlungen gehen ab.'
          : 'Der Stand laut Bank. Frühere und spätere Stände rechnet die App aus deinen Buchungen. Leer lassen, wenn du ihn nicht weißt.'}
      >
        <Feld titel="Stand">
          <span className="konto-betrag">
            {minus && <span className="rot">−</span>}
            <input
              className="zahl konto-betrag-eingabe"
              inputMode="decimal"
              placeholder="0,00"
              aria-label="Kontostand"
              value={standText}
              onChange={(e) => setStandText(betragBereinigen(e.target.value))}
            />
            <span className="zweit">€</span>
          </span>
        </Feld>
        {art === 'giro' && <Schalter titel="Im Minus (Dispo)" an={minus} setzen={setMinus} />}
        <Feld titel="Stand am">
          <input type="date" value={isoTag(standDatum)} max={isoTag(heute)}
            onChange={(e) => { const t = ausIsoTag(e.target.value); if (t !== null) setStandDatum(Math.min(t, heute)) }} />
        </Feld>
      </Sektion>}

      {art === 'tagesgeld' && (
        <Sektion fuss="Nur für die Prognose im Konto – eine Schätzung mit deinem Zinssatz. Zinssätze können sich jederzeit ändern.">
          <Feld titel="Zinssatz p. a.">
            <span className="konto-betrag">
              <input className="zahl konto-betrag-eingabe" inputMode="decimal" placeholder="z. B. 2,5" aria-label="Zinssatz"
                value={zins} onChange={(e) => setZins(e.target.value.replace(/[^0-9,.]/g, ''))} />
              <span className="zweit">%</span>
            </span>
          </Feld>
        </Sektion>
      )}

      {(art === 'tagesgeld' || art === 'bar') && (
        <Sektion titel="Sparziel">
          <Schalter titel="Sparziel festlegen" an={zielAn} setzen={setZielAn} />
          {zielAn && (
            <>
              <Feld titel="Ziel">
                <span className="konto-betrag">
                  <input className="zahl konto-betrag-eingabe" inputMode="decimal" placeholder="5.000" aria-label="Sparziel"
                    value={zielText} onChange={(e) => setZielText(betragBereinigen(e.target.value))} />
                  <span className="zweit">€</span>
                </span>
              </Feld>
              <Schalter titel="Bis zu einem Datum" an={zielDatumAn} setzen={setZielDatumAn} />
              {zielDatumAn && (
                <Feld titel="Bis">
                  <input type="date" value={isoTag(zielDatum)} min={isoTag(heute)}
                    onChange={(e) => { const t = ausIsoTag(e.target.value); if (t !== null) setZielDatum(t) }} />
                </Feld>
              )}
            </>
          )}
        </Sektion>
      )}

      {konto && konto.erkennung.length > 0 && (
        <Sektion fuss="Beim Import eines Kontoauszugs erkennt die App dieses Konto wieder. Gespeichert ist dafür nur ein verschlüsselter Fingerabdruck der Kontonummer, nicht die Nummer selbst.">
          <ZeilenKnopf onClick={nummerVergessen}>Kontonummer vergessen</ZeilenKnopf>
        </Sektion>
      )}

      {konto && konto.kennung !== GIROKONTO && (
        <Sektion fuss={benutzt
          ? 'Archivierte Konten erscheinen nicht mehr in der Auswahl; ihre Buchungen bleiben erhalten. Löschen geht nur bei Konten ohne Buchungen.'
          : undefined}>
          <ZeilenKnopf onClick={() => archivieren(!konto.archiviert)}>
            {konto.archiviert ? <><ArchiveRestore size={18} /> Wieder aktivieren</> : <><Archive size={18} /> Archivieren</>}
          </ZeilenKnopf>
          {!benutzt && (
            <ZeilenKnopf art="rot-voll" onClick={() => setFragen('loeschen')}><Trash size={18} /> Konto löschen</ZeilenKnopf>
          )}
        </Sektion>
      )}

      {fragen === 'loeschen' && konto && (
        <Dialog
          titel="Konto löschen?"
          text={`„${konto.name}“ wird gelöscht.`}
          schliessen={() => setFragen(null)}
          knoepfe={[{ text: 'Löschen', destruktiv: true, ausfuehren: loeschen }]}
        />
      )}
    </Sheet>
  )
}
