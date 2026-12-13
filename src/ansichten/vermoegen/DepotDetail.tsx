/**
 * Ein Depot: ungefährer Wert, eingezahlt, Wertpapiere, wohin das Geld ging und was zurückkam.
 * Kein Ersatz für den Broker – die App kennt keine Kurse, nur die eingetragenen Werte.
 */
import { useEffect, useMemo, useState } from 'react'
import { CalendarClock, ChevronRight, PencilLine, Plus } from 'lucide-react'
import { useDaten } from '../../daten/DatenKontext'
import type { Buchung, Dauerauftrag, Konto, Wertpapier } from '../../daten/modelle'
import {
  ART_NAMEN, depotStand, eingezahlt, fluss, hatInhalt, istDividende, stueckText, wertFunktion, wertpapiereVon, wertpapierWert,
  wertVeraltet, zurueckJeJahr,
} from '../../logik/depot'
import { euro } from '../../logik/geld'
import { ART_SYMBOL, standVerlauf } from '../../logik/konten'
import { Segmente, ZeilenKnopf } from '../../komponenten/Felder'
import { KategorieSymbol } from '../../komponenten/KategorieSymbol'
import { Kopf, Sektion, Zeile } from '../../komponenten/Liste'
import { nachOben, useTab } from '../../komponenten/TabSeiten'
import { BuchungFormular } from '../monat/BuchungFormular'
import { BuchungZeile } from '../monat/BuchungZeile'
import { WertZeile } from '../planung/Bausteine'
import { DauerauftragFormular, type AuftragVorlage } from '../planung/DauerauftragFormular'
import { VerlaufDiagramm } from '../../komponenten/diagramme/VerlaufDiagramm'
import { WertEintragen } from './WertEintragen'
import { WertpapierDetail } from './WertpapierDetail'
import { WertpapierFormular } from './WertpapierFormular'

export const datumLang = (t: number) => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })
export const vorzeichen = (c: number) => `${c > 0 ? '+' : c < 0 ? '−' : ''}${euro(Math.abs(c))}`

export const KEIN_ERSATZ = 'Kein Ersatz für deinen Broker: Die App kennt keine Kurse. Der Wert ist der zuletzt eingetragene Wert plus das seitdem Eingezahlte – eine grobe Orientierung, keine Anlageempfehlung.'

/** Sheets, die Depot- und Wertpapier-Seite gemeinsam nutzen */
export interface DepotAktionen {
  wertpapierBearbeiten: (w: Wertpapier | 'neu') => void
  wertEintragen: (papier?: string) => void
  sparplan: (v: AuftragVorlage | Dauerauftrag) => void
  buchungOeffnen: (b: Buchung) => void
}

type Zeitraum = 'jahr' | 'gesamt'

export function DepotDetail({ depot, zurueck, bearbeiten }: { depot: Konto; zurueck: () => void; bearbeiten: () => void }) {
  const { bestand } = useDaten()
  const [papier, setPapier] = useState<string | null>(null)
  const [formular, setFormular] = useState<Wertpapier | 'neu' | null>(null)
  const [wertFuer, setWertFuer] = useState<{ papier?: string } | null>(null)
  const [sparplan, setSparplan] = useState<AuftragVorlage | Dauerauftrag | null>(null)
  const [buchung, setBuchung] = useState<Buchung | null>(null)
  const [zeitraum, setZeitraum] = useState<Zeitraum>('jahr')

  const { scroller } = useTab()
  useEffect(() => { nachOben(scroller) }, [papier, scroller])

  const jetzt = Date.now()
  const jahr = new Date(jetzt).getFullYear()
  const papiere = useMemo(() => wertpapiereVon(depot.kennung, bestand), [depot.kennung, bestand])
  const stand = depotStand(depot, bestand.buchungen, bestand, jetzt)
  const leer = !hatInhalt(depot, bestand.buchungen, bestand)
  const verlauf = useMemo(
    () => standVerlauf(depot, bestand.buchungen, 12, jetzt, wertFunktion(bestand.buchungen, bestand)),
    [depot, bestand],
  )

  // Wohin ging das Geld: je Wertpapier Käufe − Verkäufe (im Jahr bzw. insgesamt)
  const verteilung = useMemo(() => {
    const vorjahr = new Date(jahr, 0, 1).getTime() - 1
    const netto = (w: Wertpapier | null, t: number) => { const e = eingezahlt(w, depot.kennung, bestand.buchungen, t); return e.kaeufe - e.verkaeufe }
    const zeilen = [...papiere.map((w) => ({ kennung: w.kennung, name: w.name, farbe: w.farbe, w })), { kennung: '', name: 'Ohne Zuordnung', farbe: '#8E8E93', w: null }]
      .map((z) => ({
        ...z,
        betrag: zeitraum === 'jahr' ? netto(z.w, jetzt) - netto(z.w, vorjahr) : eingezahlt(z.w, depot.kennung, bestand.buchungen, jetzt).netto,
      }))
      .filter((z) => z.betrag !== 0)
      .sort((a, b) => b.betrag - a.betrag)
    const max = Math.max(1, ...zeilen.map((z) => Math.abs(z.betrag)))
    return { zeilen, max }
  }, [papiere, depot.kennung, bestand.buchungen, zeitraum, jahr])

  const zurueckListe = useMemo(() => zurueckJeJahr(depot.kennung, bestand.buchungen, bestand), [depot.kennung, bestand])

  const bewegungen = useMemo(() => {
    const eigene = new Set(papiere.map((w) => w.kennung))
    return bestand.buchungen
      .filter((b) => fluss(b, depot.kennung) !== 0 || (istDividende(b) && eigene.has(b.wertpapier!)))
      .sort((a, b) => b.datum - a.datum)
      .slice(0, 20)
  }, [bestand.buchungen, depot.kennung, papiere])

  const aktionen: DepotAktionen = {
    wertpapierBearbeiten: setFormular,
    wertEintragen: (p) => setWertFuer({ papier: p }),
    sparplan: setSparplan,
    buchungOeffnen: setBuchung,
  }
  const aktiv = papiere.filter((w) => !w.archiviert)
  const offen = papier === null ? undefined : papiere.find((w) => w.kennung === papier)

  const blaetter = (
    <>
      {formular && (
        <WertpapierFormular
          depot={depot}
          papier={formular === 'neu' ? null : formular}
          schliessen={() => setFormular(null)}
          angelegt={(w) => setPapier(w.kennung)}
          geloescht={() => setPapier(null)}
        />
      )}
      {wertFuer && <WertEintragen depot={depot} nur={wertFuer.papier} schliessen={() => setWertFuer(null)} />}
      <DauerauftragFormular
        offen={sparplan !== null}
        auftrag={sparplan && 'kennung' in sparplan ? sparplan as Dauerauftrag : null}
        vorlage={sparplan && !('kennung' in sparplan) ? sparplan : undefined}
        schliessen={() => setSparplan(null)}
      />
      <BuchungFormular offen={buchung !== null} buchung={buchung} schliessen={() => setBuchung(null)} />
    </>
  )

  if (offen) {
    return (
      <>
        <WertpapierDetail papier={offen} depot={depot} zurueck={() => setPapier(null)} aktionen={aktionen} />
        {blaetter}
      </>
    )
  }

  return (
    <>
      <Kopf
        titel={depot.name}
        zurueck={{ text: 'Vermögen', ausfuehren: zurueck }}
        rechts={<button className="link kopf-knopf-text" onClick={bearbeiten}>Bearbeiten</button>}
      />

      <Sektion fuss={!leer && stand.stand === null ? 'Noch kein Wert eingetragen – bis dahin zeigt die App, was eingezahlt wurde.' : undefined}>
        <div className="zeile konto-kopf">
          <KategorieSymbol kategorie={{ symbol: ART_SYMBOL.depot, farbe: depot.farbe }} groesse={44} />
          <div className="wachsen">
            {leer ? (
              <>
                <div className="fett">Noch leer</div>
                <div className="klein zweit">Leg ein Wertpapier an und buche Käufe als Umbuchung vom Girokonto ins Depot.</div>
              </>
            ) : (
              <>
                <div className="konto-stand zahl">≈ {euro(stand.wert)}</div>
                <div className="klein zweit">
                  {stand.neuesteBewertung !== null ? `Stand vom ${datumLang(stand.neuesteBewertung)}` : 'gerechnet aus den Einzahlungen'}
                </div>
              </>
            )}
          </div>
        </div>
        {verlauf.length > 1 && <div className="zeile konto-diagramm"><VerlaufDiagramm punkte={verlauf} farbe={depot.farbe} /></div>}
        {!leer && (
          <>
            <WertZeile titel="Eingezahlt (netto)">{euro(stand.eingezahlt)}</WertZeile>
            {stand.neuesteBewertung !== null && (
              <WertZeile titel="Wert − eingezahlt">
                <span className={`fett ${stand.wert - stand.eingezahlt > 0 ? 'gruen' : stand.wert - stand.eingezahlt < 0 ? 'rot' : ''}`}>
                  {vorzeichen(stand.wert - stand.eingezahlt)}
                </span>
              </WertZeile>
            )}
          </>
        )}
      </Sektion>

      <Sektion fuss={wertVeraltet(stand, jetzt) && aktiv.length > 0
        ? stand.neuesteBewertung === null
          ? 'Schau in deinen Broker (z. B. S Broker) und trag den Wert je Wertpapier ein.'
          : `Der letzte Wert ist älter als zwei Monate – trag ihn neu aus deinem Broker ein.`
        : undefined}>
        {aktiv.length > 0 && <ZeilenKnopf onClick={() => setWertFuer({})}><PencilLine size={18} /> Wert aus dem Broker eintragen</ZeilenKnopf>}
        <ZeilenKnopf onClick={() => setFormular('neu')}><Plus size={18} /> Wertpapier hinzufügen</ZeilenKnopf>
        {aktiv.length > 0 && (
          <ZeilenKnopf onClick={() => setSparplan({ titel: `Sparplan ${aktiv[0].name}`, konto: null, gegenkonto: depot.kennung, wertpapier: aktiv[0].kennung })}>
            <CalendarClock size={18} /> Sparplan einrichten
          </ZeilenKnopf>
        )}
      </Sektion>

      {papiere.length > 0 && (
        <Sektion titel="Wertpapiere">
          {papiere.map((w) => <WertpapierZeile key={w.kennung} papier={w} oeffnen={() => setPapier(w.kennung)} />)}
          {stand.ohneZuordnung !== 0 && (
            <Zeile>
              <span className="wachsen konto-zeile-text">
                <span>Ohne Zuordnung</span>
                <span className="klein zweit">Umbuchungen ohne Wertpapier – zählen mit dem eingezahlten Betrag</span>
              </span>
              <span className="zahl">{euro(stand.ohneZuordnung)}</span>
            </Zeile>
          )}
        </Sektion>
      )}

      {!leer && (
        <Sektion titel="Wohin ging das Geld" fuss="Käufe minus Verkäufe je Wertpapier.">
          <Zeile><Segmente werte={['jahr', 'gesamt'] as const} wert={zeitraum} setzen={setZeitraum} titel={(z) => (z === 'jahr' ? String(jahr) : 'Insgesamt')} /></Zeile>
          {verteilung.zeilen.length === 0 && <div className="zeile zweit">{zeitraum === 'jahr' ? `${jahr} noch nichts angelegt.` : 'Noch nichts angelegt.'}</div>}
          {verteilung.zeilen.map((z) => (
            <div key={z.kennung} className="zeile depot-balken-zeile">
              <span className="depot-balken-name abschneiden">{z.name}</span>
              <span className="depot-balken">
                <span style={{ width: `${(Math.abs(z.betrag) / verteilung.max) * 100}%`, background: z.farbe, opacity: z.betrag < 0 ? 0.4 : 1 }} />
              </span>
              <span className="zahl depot-balken-betrag">{z.betrag < 0 ? '−' : ''}{euro(Math.abs(z.betrag))}</span>
            </div>
          ))}
        </Sektion>
      )}

      {zurueckListe.length > 0 && (
        <Sektion titel="Zurück aus dem Depot" fuss="Verkäufe gehen als Umbuchung zurück aufs Girokonto, Dividenden als Einnahme. Den Gewinn kennt die App nur, wenn du ihn aus der Abrechnung einträgst.">
          {zurueckListe.map((j) => (
            <div key={j.jahr} className="zeile">
              <span className="wachsen konto-zeile-text">
                <span>{j.jahr}</span>
                <span className="klein zweit">
                  {[j.verkaeufe > 0 ? `Verkäufe ${euro(j.verkaeufe)}` : null, j.dividenden > 0 ? `Dividenden ${euro(j.dividenden)}` : null,
                    j.gewinn !== 0 ? `Gewinn laut Abrechnung ${vorzeichen(j.gewinn)}` : null].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className="zahl">{euro(j.verkaeufe + j.dividenden)}</span>
            </div>
          ))}
        </Sektion>
      )}

      <Sektion titel="Letzte Bewegungen" fuss={KEIN_ERSATZ}>
        {bewegungen.length === 0 && <div className="zeile zweit">Noch keine Käufe, Verkäufe oder Dividenden.</div>}
        {bewegungen.map((b) => (
          <button key={b.kennung} className="zeile zeile-knopf" onClick={() => setBuchung(b)}>
            <BuchungZeile buchung={b} />
          </button>
        ))}
      </Sektion>

      {blaetter}
    </>
  )
}

function WertpapierZeile({ papier, oeffnen }: { papier: Wertpapier; oeffnen: () => void }) {
  const { bestand } = useDaten()
  const ws = wertpapierWert(papier, bestand.buchungen, bestand.bewertungen)
  const e = eingezahlt(papier, papier.depot, bestand.buchungen)
  const unter = [ART_NAMEN[papier.art], `eingezahlt ${euro(e.netto)}`]
  if (ws.stueck !== null && ws.stueck > 0) unter.push(`${ws.geschaetzt ? '≈ ' : ''}${stueckText(ws.stueck)} Stück`)
  return (
    <button className={`zeile zeile-knopf konto-zeile ${papier.archiviert ? 'blass' : ''}`} onClick={oeffnen}>
      <KategorieSymbol kategorie={{ symbol: 'trending-up', farbe: papier.farbe }} />
      <span className="wachsen konto-zeile-text">
        <span className="abschneiden">{papier.name}</span>
        <span className="klein zweit abschneiden">{unter.join(' · ')}</span>
      </span>
      <span className="zahl">≈ {euro(ws.wert)}</span>
      <ChevronRight size={18} className="zweit" />
    </button>
  )
}
