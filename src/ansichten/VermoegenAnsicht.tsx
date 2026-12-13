/** Tab „Vermögen“: Gesamtstand, Konten, Gespart im Jahr und das Umwandeln bisheriger Spar-Buchungen */
import { useEffect, useMemo, useState } from 'react'
import { ArrowRightLeft, ChevronRight, Plus, Wallet } from 'lucide-react'
import { useDaten } from '../daten/DatenKontext'
import { summe, type Konto, type KontoArt } from '../daten/modelle'
import { euro } from '../logik/geld'
import { monatsAnfang } from '../logik/datum'
import {
  ART_SYMBOL, ART_TITEL, ertraege, gesamtVerlauf, gespart, istSparkonto, kontoListe, kontoName, kontostand, sparquote,
  umwandeln, umwandelVorschlaege, type UmwandelVorschlag,
} from '../logik/konten'
import { Dialog } from '../komponenten/Dialog'
import { ZeilenKnopf } from '../komponenten/Felder'
import { KategorieSymbol } from '../komponenten/KategorieSymbol'
import { Kopf, Leer, Sektion } from '../komponenten/Liste'
import { nachOben, useTab } from '../komponenten/TabSeiten'
import { WertZeile } from './planung/Bausteine'
import { KontoDetail } from './vermoegen/KontoDetail'
import { KontoFormular } from './vermoegen/KontoFormular'
import { VerlaufDiagramm } from './vermoegen/VerlaufDiagramm'
import './vermoegen/vermoegen.css'

type Formular = { konto: Konto | null; art?: KontoArt }

export function VermoegenAnsicht() {
  const { bestand } = useDaten()
  const [offen, setOffen] = useState<string | null>(null)
  const [formular, setFormular] = useState<Formular | null>(null)

  // Beim Wechsel zwischen Übersicht und Konto nach oben (wie ein NavigationLink)
  const { scroller } = useTab()
  useEffect(() => { nachOben(scroller) }, [offen, scroller])

  const konten = useMemo(() => kontoListe(bestand.konten), [bestand.konten])
  const konto = offen === null ? undefined : konten.find((k) => k.kennung === offen)

  return (
    <>
      {konto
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
  const { bestand, buchungenSichern, auftraegeSichern } = useDaten()
  const [umwandelnFrage, setUmwandelnFrage] = useState<UmwandelVorschlag | null>(null)
  const jetzt = Date.now()
  const jahr = new Date(jetzt).getFullYear()

  const aktiv = konten.filter((k) => !k.archiviert)
  const archiviert = konten.filter((k) => k.archiviert)
  const mitStand = aktiv.filter((k) => k.startDatum !== null)
  const giro = konten.find((k) => k.art === 'giro')!

  const gesamt = mitStand.reduce((s, k) => s + (kontostand(k, bestand.buchungen, jetzt) ?? 0), 0)
  const vormonat = mitStand.reduce((s, k) => s + (kontostand(k, bestand.buchungen, monatsAnfang(jetzt) - 1) ?? 0), 0)
  const verlauf = useMemo(() => gesamtVerlauf(konten, bestand.buchungen, 12, jetzt), [konten, bestand.buchungen])

  // Gespart im laufenden Jahr (Zinsen zählen nicht als gespart, sondern stehen extra)
  const jahrBuchungen = useMemo(() => {
    const von = new Date(jahr, 0, 1).getTime(), bis = new Date(jahr + 1, 0, 1).getTime()
    return bestand.buchungen.filter((b) => b.datum >= von && b.datum < bis)
  }, [bestand.buchungen, jahr])
  const gespartJahr = gespart(jahrBuchungen, bestand.konten)
  const quote = sparquote(gespartJahr, summe(jahrBuchungen, 'Einnahme'))
  const zinsenJahr = aktiv.filter((k) => istSparkonto(k.art))
    .reduce((s, k) => s + ertraege(k.kennung, bestand.buchungen, new Date(jahr, 0, 1).getTime(), jetzt), 0)
  const hatSparkonto = aktiv.some((k) => istSparkonto(k.art))

  const vorschlaege = useMemo(() => umwandelVorschlaege(bestand), [bestand])

  async function umwandelnAusfuehren(v: UmwandelVorschlag) {
    const r = umwandeln(bestand, v.kategorie, v.nach)
    if (r.buchungen.length > 0) await buchungenSichern(r.buchungen)
    if (r.auftraege.length > 0) await auftraegeSichern(r.auftraege)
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
        <Sektion fuss="Danach rechnet die App den Stand aus deinen Buchungen weiter. Tagesgeld und Bargeld legst du mit + an.">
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

      {(hatSparkonto || gespartJahr !== 0) && (
        <Sektion
          titel={`Gespart ${jahr}`}
          fuss="Gespart = Umbuchungen vom Girokonto oder Bargeld auf Sparkonten, abzüglich Entnahmen. Die Sparquote ist der Anteil an deinen Einnahmen; Zinsen zählen nicht mit."
        >
          <WertZeile titel={gespartJahr < 0 ? 'Entnommen' : 'Gespart'}>
            <span className={`fett ${gespartJahr > 0 ? 'akzent' : ''}`}>{euro(Math.abs(gespartJahr))}</span>
          </WertZeile>
          {quote !== null && gespartJahr > 0 && <WertZeile titel="Sparquote">{Math.round(quote * 100)} %</WertZeile>}
          {hatSparkonto && <WertZeile titel="Zinsen">{euro(zinsenJahr)}</WertZeile>}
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

      <p className="sektion-fuss vermoegen-hinweis">Depots für Aktien und ETFs folgen in einem späteren Schritt.</p>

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
  const { bestand } = useDaten()
  const stand = kontostand(konto, bestand.buchungen, Date.now())
  const unter = [ART_TITEL[konto.art]]
  if (konto.zinssatz !== null && konto.art === 'tagesgeld') unter.push(`${(konto.zinssatz / 100).toLocaleString('de-DE')} %`)
  if (konto.ziel && stand !== null) unter.push(`Ziel ${Math.min(100, Math.round((stand / konto.ziel.betrag) * 100))} %`)
  return (
    <button className={`zeile zeile-knopf konto-zeile ${konto.archiviert ? 'blass' : ''}`} onClick={oeffnen}>
      <KategorieSymbol kategorie={{ symbol: ART_SYMBOL[konto.art], farbe: konto.farbe }} />
      <span className="wachsen konto-zeile-text">
        <span className="abschneiden">{konto.name}</span>
        <span className="klein zweit abschneiden">{unter.join(' · ')}</span>
      </span>
      {stand === null
        ? <span className="klein zweit">Stand fehlt</span>
        : <span className={`zahl ${stand < 0 ? 'rot' : ''}`}>{euro(stand)}</span>}
      <ChevronRight size={18} className="zweit" />
    </button>
  )
}
