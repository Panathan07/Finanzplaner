/** Tab „Vermögen“: Gesamtstand, Konten, Gespart im Jahr und das Umwandeln bisheriger Spar-Buchungen */
import { useEffect, useMemo, useState } from 'react'
import { ArrowRightLeft, ChevronRight, Plus, Wallet } from 'lucide-react'
import { useAktionen, useTeile } from '../daten/DatenKontext'
import { kategorieUmwandeln } from '../anwendung/depot'
import { summe, type Konto, type KontoArt } from '../daten/modelle'
import { euro } from '../logik/geld'
import { monatsAnfang } from '../logik/datum'
import { depotStand, dividenden, gespartNachZiel, kontowert, wertFunktion, wertVeraltet, type DepotDaten } from '../logik/depot'
import {
  ART_SYMBOL, ART_TITEL, ertraege, gesamtVerlauf, gespart, kontoListe, kontoName, sparquote,
  umwandelVorschlaege, type UmwandelVorschlag,
} from '../logik/konten'
import { Dialog } from '../komponenten/Dialog'
import { ZeilenKnopf } from '../komponenten/Felder'
import { KategorieSymbol } from '../komponenten/KategorieSymbol'
import { Kopf, Leer, Sektion } from '../komponenten/Liste'
import { nachOben, useTab } from '../komponenten/TabSeiten'
import { WertZeile } from './planung/Bausteine'
import { DepotDetail } from './vermoegen/DepotDetail'
import { KontoDetail } from './vermoegen/KontoDetail'
import { KontoFormular } from './vermoegen/KontoFormular'
import { VerlaufDiagramm } from '../komponenten/diagramme/VerlaufDiagramm'
import './vermoegen/vermoegen.css'

type Formular = { konto: Konto | null; art?: KontoArt }

export function VermoegenAnsicht() {
  const bestand = useTeile('konten')
  const [offen, setOffen] = useState<string | null>(null)
  const [formular, setFormular] = useState<Formular | null>(null)

  // Beim Wechsel zwischen Übersicht und Konto nach oben (wie ein NavigationLink)
  const { scroller } = useTab()
  useEffect(() => { nachOben(scroller) }, [offen, scroller])

  const konten = useMemo(() => kontoListe(bestand.konten), [bestand.konten])
  const konto = offen === null ? undefined : konten.find((k) => k.kennung === offen)

  return (
    <>
      {konto?.art === 'depot'
        ? <DepotDetail depot={konto} zurueck={() => setOffen(null)} bearbeiten={() => setFormular({ konto })} />
        : konto
        ? <KontoDetail konto={konto} zurueck={() => setOffen(null)} bearbeiten={() => setFormular({ konto })} />
        : <Uebersicht konten={konten} oeffnen={setOffen} formular={setFormular} />}
      {formular && (
        <KontoFormular
          konto={formular.konto}
          art={formular.art}
          schliessen={() => setFormular(null)}
          angelegt={(k) => { if (!formular.konto) setOffen(k.kennung) }}
        />
      )}
    </>
  )
}

function Uebersicht({ konten, oeffnen, formular }: {
  konten: Konto[]
  oeffnen: (kennung: string) => void
  formular: (f: Formular) => void
}) {
  const bestand = useTeile('buchungen', 'auftraege', 'konten', 'wertpapiere', 'bewertungen')
  const { ausfuehren } = useAktionen()
  const [umwandelnFrage, setUmwandelnFrage] = useState<UmwandelVorschlag | null>(null)
  const jetzt = Date.now()
  const jahr = new Date(jetzt).getFullYear()

  const aktiv = konten.filter((k) => !k.archiviert)
  const archiviert = konten.filter((k) => k.archiviert)
  const giro = konten.find((k) => k.art === 'giro')!

  // Depots zählen mit ihrem ungefähren Wert (letzter eingetragener Wert + seitdem eingezahlt)
  const dd: DepotDaten = useMemo(() => ({ wertpapiere: bestand.wertpapiere, bewertungen: bestand.bewertungen }), [bestand.wertpapiere, bestand.bewertungen])
  const wert = useMemo(() => wertFunktion(bestand.buchungen, dd), [bestand.buchungen, dd])
  const mitStand = aktiv.filter((k) => wert(k, jetzt) !== null)
  const gesamt = mitStand.reduce((s, k) => s + (wert(k, jetzt) ?? 0), 0)
  const vormonat = mitStand.reduce((s, k) => s + (wert(k, monatsAnfang(jetzt) - 1) ?? 0), 0)
  const verlauf = useMemo(() => gesamtVerlauf(konten, bestand.buchungen, 12, jetzt, wert), [konten, bestand.buchungen, wert])

  // Gespart im laufenden Jahr (Zinsen zählen nicht als gespart, sondern stehen extra)
  const jahrBuchungen = useMemo(() => {
    const von = new Date(jahr, 0, 1).getTime(), bis = new Date(jahr + 1, 0, 1).getTime()
    return bestand.buchungen.filter((b) => b.datum >= von && b.datum < bis)
  }, [bestand.buchungen, jahr])
  const gespartJahr = gespart(jahrBuchungen, bestand.konten)
  const quote = sparquote(gespartJahr, summe(jahrBuchungen, 'Einnahme'))
  const zinsenJahr = aktiv.filter((k) => k.art === 'tagesgeld')
    .reduce((s, k) => s + ertraege(k.kennung, bestand.buchungen, new Date(jahr, 0, 1).getTime(), jetzt), 0)
  const hatSparkonto = aktiv.some((k) => k.art === 'tagesgeld')
  const hatDepot = konten.some((k) => k.art === 'depot')
  const ziele = useMemo(() => gespartNachZiel(jahrBuchungen, bestand.konten, dd), [jahrBuchungen, bestand.konten, dd])
  const dividendenJahr = useMemo(() => dividenden(
    bestand.buchungen, new Set(bestand.wertpapiere.map((w) => w.kennung)), new Date(jahr, 0, 1).getTime(), jetzt,
  ), [bestand.buchungen, bestand.wertpapiere, jahr])

  const vorschlaege = useMemo(() => umwandelVorschlaege(bestand), [bestand])

  async function umwandelnAusfuehren(v: UmwandelVorschlag) {
    await ausfuehren(kategorieUmwandeln(bestand, v.kategorie, v.nach))
  }

  return (
    <>
      <Kopf
        titel="Vermögen"
        rechts={
          <button className="knopf-symbol" onClick={() => formular({ konto: null })} aria-label="Neues Konto" title="Neues Konto">
            <Plus size={26} strokeWidth={2.2} />
          </button>
        }
      />

      {mitStand.length === 0 ? (
        <Sektion fuss="Danach rechnet die App den Stand aus deinen Buchungen weiter. Tagesgeld, Bargeld und Depots legst du mit + an.">
          <Leer
            symbol={<Wallet size={40} />}
            titel="Wie viel hast du?"
            text="Trag einmal den Stand deines Girokontos laut Bank ein – dann siehst du hier, wie sich dein Vermögen entwickelt."
          />
          <ZeilenKnopf onClick={() => formular({ konto: giro })}>Stand des Girokontos eintragen</ZeilenKnopf>
        </Sektion>
      ) : (
        <Sektion>
          <div className="zeile vermoegen-gesamt">
            <div className="klein zweit">Gesamt</div>
            <div className={`konto-stand zahl ${gesamt < 0 ? 'rot' : ''}`}>{euro(gesamt)}</div>
            <div className="klein zweit">
              {gesamt === vormonat
                ? 'Unverändert seit Monatsanfang'
                : `${gesamt > vormonat ? '+' : '−'}${euro(Math.abs(gesamt - vormonat))} seit Monatsanfang`}
            </div>
          </div>
          {verlauf.length > 1 && <div className="zeile konto-diagramm"><VerlaufDiagramm punkte={verlauf} /></div>}
        </Sektion>
      )}

      <Sektion titel="Konten">
        {aktiv.map((k) => <KontoZeile key={k.kennung} konto={k} oeffnen={() => oeffnen(k.kennung)} />)}
      </Sektion>

      {(hatSparkonto || hatDepot || gespartJahr !== 0) && (
        <Sektion
          titel={`Gespart ${jahr}`}
          fuss={`Gespart = Umbuchungen vom Girokonto oder Bargeld auf Tagesgeld${hatDepot ? ' und Depots' : ''}, abzüglich Entnahmen${hatDepot ? ' und Verkäufen' : ''}. Die Sparquote ist der Anteil an deinen Einnahmen; Zinsen${hatDepot ? ' und Dividenden' : ''} zählen nicht mit.`}
        >
          <WertZeile titel={gespartJahr < 0 ? 'Entnommen' : 'Gespart'}>
            <span className={`fett ${gespartJahr > 0 ? 'akzent' : ''}`}>{euro(Math.abs(gespartJahr))}</span>
          </WertZeile>
          {ziele.length > 1 && ziele.map((z) => (
            <WertZeile key={z.kennung} titel={<span className="gespart-ziel"><span className="punkt" style={{ background: z.farbe }} />{z.name}</span>}>
              <span className="zweit">{z.betrag < 0 ? '−' : ''}{euro(Math.abs(z.betrag))}</span>
            </WertZeile>
          ))}
          {quote !== null && gespartJahr > 0 && <WertZeile titel="Sparquote">{Math.round(quote * 100)} %</WertZeile>}
          {hatSparkonto && <WertZeile titel="Zinsen">{euro(zinsenJahr)}</WertZeile>}
          {(hatDepot || dividendenJahr > 0) && <WertZeile titel="Dividenden">{euro(dividendenJahr)}</WertZeile>}
        </Sektion>
      )}

      {vorschlaege.length > 0 && (
        <Sektion
          titel="Bisherige Buchungen"
          fuss="Bisher als Ausgabe erfasstes Sparen oder Abheben kann zur Umbuchung werden. Dann zählt es nicht mehr als Ausgabe, sondern landet auf dem Konto."
        >
          {vorschlaege.map((v) => (
            <button key={`${v.kategorie}-${v.nach}`} className="zeile zeile-knopf" onClick={() => setUmwandelnFrage(v)}>
              <ArrowRightLeft size={20} className="akzent" />
              <span className="wachsen konto-zeile-text">
                <span className="abschneiden">„{v.kategorie}“ → {kontoName(v.nach, bestand.konten)}</span>
                <span className="klein zweit">
                  {v.anzahl} {v.anzahl === 1 ? 'Buchung' : 'Buchungen'} · {euro(v.summe)}
                  {v.auftraege > 0 ? ` · ${v.auftraege} ${v.auftraege === 1 ? 'Dauerauftrag' : 'Daueraufträge'}` : ''}
                </span>
              </span>
              <ChevronRight size={18} className="zweit" />
            </button>
          ))}
        </Sektion>
      )}

      {archiviert.length > 0 && (
        <Sektion titel="Archiviert">
          {archiviert.map((k) => <KontoZeile key={k.kennung} konto={k} oeffnen={() => oeffnen(k.kennung)} />)}
        </Sektion>
      )}

      {umwandelnFrage && (
        <Dialog
          titel="In Umbuchungen umwandeln?"
          text={`Alle ${umwandelnFrage.anzahl} Ausgaben der Kategorie „${umwandelnFrage.kategorie}“${umwandelnFrage.auftraege > 0 ? ' und ihre Daueraufträge' : ''} werden zu Umbuchungen auf „${kontoName(umwandelnFrage.nach, bestand.konten)}“. Sie zählen dann nicht mehr als Ausgaben. Über die Sicherung lässt sich das rückgängig machen.`}
          schliessen={() => setUmwandelnFrage(null)}
          knoepfe={[{ text: 'Umwandeln', ausfuehren: () => void umwandelnAusfuehren(umwandelnFrage) }]}
        />
      )}
    </>
  )
}

function KontoZeile({ konto, oeffnen }: { konto: Konto; oeffnen: () => void }) {
  const bestand = useTeile('buchungen', 'wertpapiere', 'bewertungen')
  const jetzt = Date.now()
  const depot = konto.art === 'depot' ? depotStand(konto, bestand.buchungen, bestand, jetzt) : null
  const stand = kontowert(konto, bestand.buchungen, bestand, jetzt)
  const unter = [ART_TITEL[konto.art]]
  let hinweis: string | null = null
  if (konto.zinssatz !== null && konto.art === 'tagesgeld') unter.push(`${(konto.zinssatz / 100).toLocaleString('de-DE')} %`)
  if (konto.ziel && stand !== null) unter.push(`Ziel ${Math.min(100, Math.round((stand / konto.ziel.betrag) * 100))} %`)
  if (depot && stand !== null) {
    if (depot.neuesteBewertung !== null) unter.push(`Stand ${tagMonat(depot.neuesteBewertung)}`)
    unter.push(`eingezahlt ${euro(depot.eingezahlt)}`)
    if (wertVeraltet(depot, jetzt) && !konto.archiviert) hinweis = depot.neuesteBewertung === null ? 'Wert noch nicht eingetragen' : 'Wert aus dem Broker aktualisieren'
  }
  return (
    <button className={`zeile zeile-knopf konto-zeile ${konto.archiviert ? 'blass' : ''}`} onClick={oeffnen}>
      <KategorieSymbol kategorie={{ symbol: ART_SYMBOL[konto.art], farbe: konto.farbe }} />
      <span className="wachsen konto-zeile-text">
        <span className="abschneiden">{konto.name}</span>
        <span className="klein zweit abschneiden">{unter.join(' · ')}</span>
        {hinweis && <span className="klein orange abschneiden">{hinweis}</span>}
      </span>
      {stand === null
        ? <span className="klein zweit">{konto.art === 'depot' ? 'leer' : 'Stand fehlt'}</span>
        : <span className={`zahl ${stand < 0 ? 'rot' : ''}`}>{depot ? '≈ ' : ''}{euro(stand)}</span>}
      <ChevronRight size={18} className="zweit" />
    </button>
  )
}

const tagMonat = (t: number) => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })
