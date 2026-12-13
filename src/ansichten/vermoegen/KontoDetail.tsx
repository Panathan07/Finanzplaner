/** Ein Konto: Stand, Verlauf, Kontostand prüfen, Zinsen, Sparziel, Prognose und letzte Bewegungen */
import { useMemo, useState } from 'react'
import { Scale } from 'lucide-react'
import { useDaten } from '../../daten/DatenKontext'
import { FALLBACK, neueKennung, type Buchung, type Konto } from '../../daten/modelle'
import { betragBereinigen } from '../../logik/betrag'
import { ausIsoTag, isoTag, monatsAnfang, tagesAnfang } from '../../logik/datum'
import { euro } from '../../logik/geld'
import {
  ART_SYMBOL, ertraege, istSparkonto, kontostand, mitStand, monatsRate, prognose, sparziel, standVerlauf, wirkung,
} from '../../logik/konten'
import { Feld, Schalter, Segmente, ZeilenKnopf } from '../../komponenten/Felder'
import { KategorieSymbol } from '../../komponenten/KategorieSymbol'
import { Kopf, Sektion, Zeile } from '../../komponenten/Liste'
import { Sheet } from '../../komponenten/Sheet'
import { BuchungFormular } from '../monat/BuchungFormular'
import { BuchungZeile } from '../monat/BuchungZeile'
import { WertZeile } from '../planung/Bausteine'
import { standAusText } from './KontoFormular'
import { VerlaufDiagramm, type DiagrammPunkt } from '../../komponenten/diagramme/VerlaufDiagramm'

const ZEITRAEUME = ['12', '24', '60'] as const
type Zeitraum = (typeof ZEITRAEUME)[number]
const datumLang = (t: number) => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })
const monatJahr = (t: number) => new Date(t).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })

export function KontoDetail({ konto, zurueck, bearbeiten }: { konto: Konto; zurueck: () => void; bearbeiten: () => void }) {
  const { bestand } = useDaten()
  const [pruefen, setPruefen] = useState(false)
  const [buchung, setBuchung] = useState<Buchung | null>(null)
  const [zeitraum, setZeitraum] = useState<Zeitraum>('12')

  const jetzt = Date.now()
  const stand = kontostand(konto, bestand.buchungen, jetzt)
  const verlauf = useMemo(() => standVerlauf(konto, bestand.buchungen, 12, jetzt), [konto, bestand.buchungen])
  const monatsBeginn = monatsAnfang(jetzt)
  const seitMonatsanfang = stand === null ? 0 : stand - (kontostand(konto, bestand.buchungen, monatsBeginn - 1) ?? stand)
  const sparkonto = istSparkonto(konto.art)
  const rate = monatsRate(konto.kennung, bestand.auftraege)
  const ziel = stand === null ? null : sparziel(konto, stand, rate, jetzt)
  const vorschau = useMemo(
    () => (sparkonto && stand !== null ? prognose(konto, bestand.buchungen, bestand.auftraege, Number(zeitraum) + 1, jetzt) : []),
    [konto, bestand, zeitraum, sparkonto, stand],
  )
  const zinsenJahr = ertraege(konto.kennung, bestand.buchungen, new Date(new Date().getFullYear(), 0, 1).getTime(), jetzt)

  // Diagramm: 12 Monate Verlauf, bei Sparkonten die nächsten 12 Monate gestrichelt
  const punkte: DiagrammPunkt[] = [
    ...verlauf,
    ...(sparkonto ? vorschau.slice(1, 13).map((p) => ({ monat: p.monat, stand: p.stand, geschaetzt: true })) : []),
  ]

  const bewegungen = useMemo(() => bestand.buchungen
    .filter((b) => wirkung(b, konto.kennung) !== 0)
    .sort((a, b) => b.datum - a.datum)
    .slice(0, 20), [bestand.buchungen, konto.kennung])

  return (
    <>
      <Kopf
        titel={konto.name}
        zurueck={{ text: 'Vermögen', ausfuehren: zurueck }}
        rechts={<button className="link kopf-knopf-text" onClick={bearbeiten}>Bearbeiten</button>}
      />

      <Sektion>
        <div className="zeile konto-kopf">
          <KategorieSymbol kategorie={{ symbol: ART_SYMBOL[konto.art], farbe: konto.farbe }} groesse={44} />
          <div className="wachsen">
            {stand === null ? (
              <>
                <div className="fett">Stand noch nicht eingetragen</div>
                <div className="klein zweit">Trag einmal den Stand laut Bank ein – den Rest rechnet die App.</div>
              </>
            ) : (
              <>
                <div className={`konto-stand zahl ${stand < 0 ? 'rot' : ''}`}>{euro(stand)}</div>
                <div className="klein zweit">
                  {seitMonatsanfang === 0 ? 'Unverändert seit Monatsanfang' : `${seitMonatsanfang > 0 ? '+' : '−'}${euro(Math.abs(seitMonatsanfang))} seit Monatsanfang`}
                </div>
              </>
            )}
          </div>
        </div>
        {punkte.length > 1 && (
          <div className="zeile konto-diagramm"><VerlaufDiagramm punkte={punkte} farbe={konto.farbe} /></div>
        )}
      </Sektion>

      <Sektion fuss={stand !== null && konto.startDatum !== null ? `Gerechnet ab dem Stand vom ${datumLang(konto.startDatum)}.` : undefined}>
        {stand === null
          ? <ZeilenKnopf onClick={bearbeiten}>Kontostand eintragen</ZeilenKnopf>
          : <ZeilenKnopf onClick={() => setPruefen(true)}><Scale size={18} /> Kontostand prüfen</ZeilenKnopf>}
      </Sektion>

      {sparkonto && (
        <Sektion titel="Zinsen">
          <WertZeile titel={`Zinsen ${new Date().getFullYear()}`}>{euro(zinsenJahr)}</WertZeile>
          <WertZeile titel="Zinssatz">
            {konto.zinssatz === null ? <span className="zweit">nicht eingetragen</span> : `${(konto.zinssatz / 100).toLocaleString('de-DE')} % p. a.`}
          </WertZeile>
        </Sektion>
      )}

      {ziel && (
        <Sektion titel="Sparziel" fuss={zielText(ziel)}>
          <div className="zeile sparziel">
            <div className="sparziel-kopf">
              <span className="zahl fett">{euro(ziel.stand)}</span>
              <span className="zweit zahl">von {euro(ziel.ziel)}{konto.ziel?.datum ? ` bis ${datumLang(konto.ziel.datum)}` : ''}</span>
            </div>
            <div className="sparziel-balken" role="progressbar" aria-valuenow={Math.round(ziel.anteil * 100)} aria-valuemin={0} aria-valuemax={100}>
              <span style={{ width: `${ziel.anteil * 100}%`, background: konto.farbe }} />
            </div>
          </div>
        </Sektion>
      )}

      {sparkonto && stand !== null && vorschau.length > 0 && (
        <Sektion
          titel="Prognose"
          fuss="Schätzung: heutiger Stand plus deine Daueraufträge (z. B. Sparrate) und Zinsen mit dem eingetragenen Zinssatz, monatlich gutgeschrieben. Zinssätze können sich ändern – keine Anlageempfehlung."
        >
          <Zeile><Segmente werte={ZEITRAEUME} wert={zeitraum} setzen={setZeitraum} titel={(z) => (z === '60' ? '5 Jahre' : `${z} Monate`)} /></Zeile>
          <WertZeile titel={`Ende ${monatJahr(vorschau[vorschau.length - 1].monat)}`}>
            <span className="fett">{euro(vorschau[vorschau.length - 1].stand)}</span>
          </WertZeile>
          <WertZeile titel="davon Zinsen">{euro(vorschau.reduce((s, p) => s + p.zinsen, 0))}</WertZeile>
          <WertZeile titel="Geplante Rate pro Monat">{rate === 0 ? <span className="zweit">keine</span> : `${rate > 0 ? '+' : '−'}${euro(Math.abs(rate))}`}</WertZeile>
        </Sektion>
      )}

      <Sektion titel="Letzte Bewegungen">
        {bewegungen.length === 0 && <div className="zeile zweit">Noch keine Buchungen auf diesem Konto.</div>}
        {bewegungen.map((b) => (
          <button key={b.kennung} className="zeile zeile-knopf" onClick={() => setBuchung(b)}>
            <BuchungZeile buchung={b} />
          </button>
        ))}
      </Sektion>

      {pruefen && stand !== null && <KontostandPruefen konto={konto} schliessen={() => setPruefen(false)} />}
      <BuchungFormular offen={buchung !== null} buchung={buchung} schliessen={() => setBuchung(null)} />
    </>
  )
}

function zielText(z: NonNullable<ReturnType<typeof sparziel>>): string {
  if (z.erreicht) return 'Ziel erreicht.'
  const teile = [`Es fehlen noch ${euro(z.fehlt)}.`]
  if (z.noetig !== null && z.monate !== null) {
    teile.push(`Dafür wären ${euro(z.noetig)} pro Monat nötig (${z.monate} ${z.monate === 1 ? 'Monat' : 'Monate'}).`)
    if (z.rate > 0) {
      teile.push(z.rate >= z.noetig ? `Deine geplante Rate von ${euro(z.rate)} reicht.` : `Deine geplante Rate von ${euro(z.rate)} reicht nicht – es fehlen ${euro(z.noetig - z.rate)} pro Monat.`)
    }
  } else if (z.rate > 0) {
    teile.push(`Mit deiner geplanten Rate von ${euro(z.rate)} pro Monat in etwa ${Math.ceil(z.fehlt / z.rate)} Monaten.`)
  }
  return teile.join(' ')
}

/** Echten Stand eingeben → Abweichung, dann Stand übernehmen oder Differenz als Buchung eintragen */
function KontostandPruefen({ konto, schliessen }: { konto: Konto; schliessen: () => void }) {
  const { bestand, kontenSetzen, buchungenSichern } = useDaten()
  const heute = tagesAnfang(Date.now())
  const [text, setText] = useState('')
  const [minus, setMinus] = useState(false)
  const [datum, setDatum] = useState(heute)
  const eingabe = standAusText(text)
  const echt = eingabe === null ? null : minus ? -eingabe : eingabe
  const app = kontostand(konto, bestand.buchungen, datum) ?? 0
  const differenz = echt === null ? null : echt - app

  function standUebernehmen() {
    if (echt === null) return
    void kontenSetzen(bestand.konten.map((k) => (k.kennung === konto.kennung ? mitStand(k, echt, datum, bestand.buchungen) : k)))
    schliessen()
  }

  function alsBuchung() {
    if (differenz === null || differenz === 0) return
    const bar = konto.art === 'bar'
    const b: Buchung = {
      kennung: neueKennung(),
      titel: bar && differenz < 0 ? 'Bar ausgegeben (nicht erfasst)' : 'Ausgleich Kontostand',
      betrag: Math.abs(differenz), datum, typ: differenz > 0 ? 'Einnahme' : 'Ausgabe', kategorie: FALLBACK,
      notiz: `Abgleich mit dem Stand vom ${datumLang(datum)}`, wiederkehrend: false, dauerauftragID: null,
      konto: konto.kennung === 'GIROKONTO' ? null : konto.kennung,
    }
    void buchungenSichern([b])
    schliessen()
  }

  return (
    <Sheet titel="Kontostand prüfen" offen schliessen={schliessen}>
      <Sektion fuss="Den Stand laut Bank (oder im Portemonnaie) eingeben – die App vergleicht ihn mit ihrem Stand.">
        <Feld titel="Stand laut Bank">
          <span className="konto-betrag">
            {minus && <span className="rot">−</span>}
            <input className="zahl konto-betrag-eingabe" inputMode="decimal" placeholder="0,00" aria-label="Echter Kontostand" autoFocus
              value={text} onChange={(e) => setText(betragBereinigen(e.target.value))} />
            <span className="zweit">€</span>
          </span>
        </Feld>
        {konto.art === 'giro' && <Schalter titel="Im Minus (Dispo)" an={minus} setzen={setMinus} />}
        <Feld titel="Am">
          <input type="date" value={isoTag(datum)} max={isoTag(heute)}
            onChange={(e) => { const t = ausIsoTag(e.target.value); if (t !== null) setDatum(Math.min(t, heute)) }} />
        </Feld>
      </Sektion>

      <Sektion>
        <WertZeile titel="Stand in der App">{euro(app)}</WertZeile>
        {differenz !== null && (
          <WertZeile titel="Abweichung">
            <span className={`fett ${differenz === 0 ? 'gruen' : 'rot'}`}>{differenz === 0 ? 'keine ✓' : `${differenz > 0 ? '+' : '−'}${euro(Math.abs(differenz))}`}</span>
          </WertZeile>
        )}
      </Sektion>

      {differenz !== null && differenz !== 0 && (
        <Sektion fuss={`„Als Buchung eintragen“ legt eine ${differenz > 0 ? 'Einnahme' : 'Ausgabe'} „Sonstiges“ über die Differenz an – sie zählt in der Monatsübersicht mit. „Stand übernehmen“ rechnet nur ab jetzt mit dem neuen Stand.`}>
          <ZeilenKnopf onClick={alsBuchung}>Differenz als Buchung eintragen</ZeilenKnopf>
          <ZeilenKnopf onClick={standUebernehmen}>Nur Stand übernehmen</ZeilenKnopf>
        </Sektion>
      )}
      {differenz === 0 && (
        <Sektion><ZeilenKnopf onClick={schliessen}>Fertig</ZeilenKnopf></Sektion>
      )}
    </Sheet>
  )
}
