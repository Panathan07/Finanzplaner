/** Ein Wertpapier: Wert, eingezahlt, zurück, Stück, Einstand nach FIFO, Sparplan, eingetragene Werte und Bewegungen */
import { useMemo, useState } from 'react'
import { CalendarClock, ChevronRight, PencilLine, Trash } from 'lucide-react'
import { useDaten } from '../../daten/DatenKontext'
import type { Bewertung, Konto, Wertpapier } from '../../daten/modelle'
import { ART_NAMEN, dividenden, eingezahlt, fifo, fluesse, istDividende, stueckText, wertpapierWert } from '../../logik/depot'
import { euro } from '../../logik/geld'
import { rhythmusText } from '../../logik/planer'
import { Dialog } from '../../komponenten/Dialog'
import { ZeilenKnopf } from '../../komponenten/Felder'
import { KategorieSymbol } from '../../komponenten/KategorieSymbol'
import { Kopf, Sektion } from '../../komponenten/Liste'
import { BuchungZeile } from '../monat/BuchungZeile'
import { WertZeile } from '../planung/Bausteine'
import { datumLang, KEIN_ERSATZ, vorzeichen, type DepotAktionen } from './DepotDetail'

const datumKurz = (t: number) => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })

export function WertpapierDetail({ papier, depot, zurueck, aktionen }: {
  papier: Wertpapier
  depot: Konto
  zurueck: () => void
  aktionen: DepotAktionen
}) {
  const { bestand, bewertungenSetzen } = useDaten()
  const [loeschen, setLoeschen] = useState<Bewertung | null>(null)

  const ws = wertpapierWert(papier, bestand.buchungen, bestand.bewertungen)
  const e = eingezahlt(papier, depot.kennung, bestand.buchungen)
  const divGesamt = dividenden(bestand.buchungen, new Set([papier.kennung]), 0, Date.now())
  const einstand = useMemo(() => fifo(papier, bestand.buchungen), [papier, bestand.buchungen])
  const sparplaene = bestand.auftraege.filter((a) => a.wertpapier === papier.kennung)
  const werte = (bestand.bewertungen ?? []).filter((b) => b.wertpapier === papier.kennung).sort((a, b) => b.datum - a.datum)
  const bewegungen = useMemo(() => [
    ...fluesse(bestand.buchungen, depot.kennung, papier.kennung),
    ...bestand.buchungen.filter((b) => istDividende(b) && b.wertpapier === papier.kennung),
  ].sort((a, b) => b.datum - a.datum), [bestand.buchungen, depot.kennung, papier.kennung])

  const hatWert = ws.stand !== null
  const differenz = ws.wert - e.netto

  return (
    <>
      <Kopf
        titel={papier.name}
        zurueck={{ text: depot.name, ausfuehren: zurueck }}
        rechts={<button className="link kopf-knopf-text" onClick={() => aktionen.wertpapierBearbeiten(papier)}>Bearbeiten</button>}
      />

      <Sektion fuss={hatWert ? undefined : 'Noch kein Wert eingetragen – bis dahin zeigt die App, was eingezahlt wurde.'}>
        <div className="zeile konto-kopf">
          <KategorieSymbol kategorie={{ symbol: 'trending-up', farbe: papier.farbe }} groesse={44} />
          <div className="wachsen">
            <div className="konto-stand zahl">≈ {euro(ws.wert)}</div>
            <div className="klein zweit">{hatWert ? `Stand vom ${datumLang(ws.stand!)}` : 'gerechnet aus den Einzahlungen'}</div>
          </div>
        </div>
        <WertZeile titel="Eingezahlt (netto)">{euro(e.netto)}</WertZeile>
        {hatWert && (
          <WertZeile titel="Wert − eingezahlt">
            <span className={`fett ${differenz > 0 ? 'gruen' : differenz < 0 ? 'rot' : ''}`}>{vorzeichen(differenz)}</span>
          </WertZeile>
        )}
        <WertZeile titel="Käufe">{euro(e.kaeufe)}</WertZeile>
        {e.verkaeufe > 0 && <WertZeile titel="Verkäufe">{euro(e.verkaeufe)}</WertZeile>}
        {papier.vorher && <WertZeile titel={`Vor der App (bis ${datumKurz(papier.vorher.datum)})`}>{euro(papier.vorher.eingezahlt)}</WertZeile>}
        {divGesamt > 0 && <WertZeile titel="Dividenden">{euro(divGesamt)}</WertZeile>}
        {ws.stueck !== null && ws.stueck > 0 && (
          <WertZeile titel={ws.geschaetzt ? 'Stück (geschätzt)' : 'Stück'}>{stueckText(ws.stueck)}</WertZeile>
        )}
      </Sektion>

      <Sektion>
        {!papier.archiviert && (
          <ZeilenKnopf onClick={() => aktionen.wertEintragen(papier.kennung)}><PencilLine size={18} /> Wert aus dem Broker eintragen</ZeilenKnopf>
        )}
      </Sektion>

      {(e.kaeufe > 0 || papier.vorher) && (
        <Sektion
          titel="Einstand (FIFO)"
          fuss={einstand
            ? `Verkauft gelten immer die ältesten Anteile zuerst (wie beim Finanzamt). Ist bei einem Verkauf der Gewinn laut Abrechnung eingetragen, zählt dieser.${einstand.geschaetzt ? ' Enthält geschätzte Stückzahlen aus dem Sparplan.' : ''}`
            : 'Nicht berechenbar: Dafür braucht die App bei jedem Kauf und Verkauf die Stückzahl (steht in der Abrechnung). Für „wohin geht das Geld“ ist das nicht nötig.'}
        >
          {einstand ? (
            <>
              <WertZeile titel="Einstand des Bestands">{euro(einstand.einstand)}</WertZeile>
              {einstand.verkaeufe.map((v) => (
                <WertZeile key={v.kennung} titel={`Verkauf ${datumKurz(v.datum)}${v.laut === 'abrechnung' ? ' (laut Abrechnung)' : ''}`}>
                  <span className={v.gewinn > 0 ? 'gruen' : v.gewinn < 0 ? 'rot' : ''}>{vorzeichen(v.gewinn)}</span>
                </WertZeile>
              ))}
            </>
          ) : <div className="zeile zweit">Stückzahlen fehlen</div>}
        </Sektion>
      )}

      <Sektion titel="Sparplan" fuss={sparplaene.length > 0 ? 'Fällige Raten trägt die App automatisch als Umbuchung ein. Die Stückzahl schätzt sie aus dem letzten Wert mit Stückzahl.' : undefined}>
        {sparplaene.map((a) => (
          <button key={a.kennung} className={`zeile zeile-knopf ${a.pausiert ? 'blass' : ''}`} onClick={() => aktionen.sparplan(a)}>
            <CalendarClock size={20} className="akzent" />
            <span className="wachsen konto-zeile-text">
              <span className="abschneiden">{a.titel || 'Sparplan'}</span>
              <span className="klein zweit">{rhythmusText(a)}{a.pausiert ? ' · pausiert' : ''}</span>
            </span>
            <span className="zahl">{euro(a.betrag)}</span>
            <ChevronRight size={18} className="zweit" />
          </button>
        ))}
        {!papier.archiviert && (
          <ZeilenKnopf onClick={() => aktionen.sparplan({ titel: `Sparplan ${papier.name}`, konto: null, gegenkonto: depot.kennung, wertpapier: papier.kennung })}>
            <CalendarClock size={18} /> Sparplan einrichten
          </ZeilenKnopf>
        )}
      </Sektion>

      <Sektion titel="Angaben">
        <WertZeile titel="Art">{ART_NAMEN[papier.art]}</WertZeile>
        <WertZeile titel="ISIN">{papier.isin ?? <span className="zweit">–</span>}</WertZeile>
        <WertZeile titel="WKN">{papier.wkn ?? <span className="zweit">–</span>}</WertZeile>
        <WertZeile titel="Handelswährung">{papier.waehrung}</WertZeile>
      </Sektion>

      {werte.length > 0 && (
        <Sektion titel="Eingetragene Werte">
          {werte.map((b) => (
            <div key={b.kennung} className="zeile">
              <span className="wachsen konto-zeile-text">
                <span className="zahl">{datumKurz(b.datum)}</span>
                {b.stueck !== null && <span className="klein zweit">{stueckText(b.stueck)} Stück</span>}
              </span>
              <span className="zahl">{euro(b.wert)}</span>
              <button className="knopf-symbol rot" aria-label={`Wert vom ${datumKurz(b.datum)} löschen`} title="Löschen" onClick={() => setLoeschen(b)}>
                <Trash size={18} />
              </button>
            </div>
          ))}
        </Sektion>
      )}

      <Sektion titel="Käufe, Verkäufe und Dividenden" fuss={KEIN_ERSATZ}>
        {bewegungen.length === 0 && <div className="zeile zweit">Noch keine Buchungen. Käufe buchst du als Umbuchung vom Girokonto ins Depot mit diesem Wertpapier.</div>}
        {bewegungen.map((b) => (
          <button key={b.kennung} className="zeile zeile-knopf" onClick={() => aktionen.buchungOeffnen(b)}>
            <BuchungZeile buchung={b} />
          </button>
        ))}
      </Sektion>

      {loeschen && (
        <Dialog
          titel="Wert löschen?"
          text={`Der eingetragene Wert vom ${datumLang(loeschen.datum)} (${euro(loeschen.wert)}) wird gelöscht.`}
          schliessen={() => setLoeschen(null)}
          knoepfe={[{
            text: 'Löschen', destruktiv: true,
            ausfuehren: () => void bewertungenSetzen((bestand.bewertungen ?? []).filter((b) => b.kennung !== loeschen.kennung)),
          }]}
        />
      )}
    </>
  )
}
