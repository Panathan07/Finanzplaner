/**
 * Tab „Planung“ – Port von `PlanungView` (PlanungView.swift):
 * Daueraufträge (Monatsübersicht, Aktiv / Pausiert / Beendet) und Vorschau der geplanten Termine.
 */
import { useEffect, useRef, useState } from 'react'
import { CalendarClock, CirclePause, Plus } from 'lucide-react'
import { useDaten } from '../daten/DatenKontext'
import { anzeigeTitel, type Dauerauftrag } from '../daten/modelle'
import { euro } from '../logik/geld'
import { faelligeBuchungen, fortsetzen, istBeendet, rhythmusText, type GeplanterTermin } from '../logik/planer'
import { Kopf, Leer, Sektion } from '../komponenten/Liste'
import { Segmente } from '../komponenten/Felder'
import { Dialog } from '../komponenten/Dialog'
import { KategorieSymbol, symbolFuer } from '../komponenten/KategorieSymbol'
import { DauerauftragFormular } from './planung/DauerauftragFormular'
import { WertZeile } from './planung/Bausteine'
import { abschnitte, betragFarbe, betragMitVorzeichen, monatsSumme, statusText, umbuchungZiel, vorschau } from '../logik/planungHilfen'
import './planung/planung.css'
import { useTab } from '../komponenten/TabSeiten'

type Ansicht = 'Daueraufträge' | 'Vorschau'
const ANSICHTEN: Ansicht[] = ['Daueraufträge', 'Vorschau']
const ZEITRAEUME = ['1', '3', '6', '12'] as const
type Zeitraum = (typeof ZEITRAEUME)[number]

export function PlanungsAnsicht() {
  const { bestand, auftraegeSichern, buchungenSichern } = useDaten()
  const [ansicht, setAnsicht] = useState<Ansicht>('Daueraufträge')
  const [monateVoraus, setMonateVoraus] = useState<Zeitraum>('3')
  const [formular, setFormular] = useState<{ offen: boolean; auftrag: Dauerauftrag | null }>({ offen: false, auftrag: null })
  const [menue, setMenue] = useState<Dauerauftrag | null>(null)

  const neu = () => setFormular({ offen: true, auftrag: null })
  const bearbeiten = (a: Dauerauftrag) => setFormular({ offen: true, auftrag: a })

  // ⌘N / Strg+N: neuer Dauerauftrag (nur solange dieser Tab offen ist)
  const formularOffen = formular.offen
  const { aktiv: tabAktiv } = useTab()
  useEffect(() => {
    if (formularOffen || !tabAktiv) return
    const taste = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        setFormular({ offen: true, auftrag: null })
      }
    }
    window.addEventListener('keydown', taste)
    return () => window.removeEventListener('keydown', taste)
  }, [formularOffen, tabAktiv])

  async function pausieren(a: Dauerauftrag) {
    await auftraegeSichern([{ ...a, pausiert: true }])
  }

  async function fortsetzenUndEintragen(a: Dauerauftrag) {
    const weiter = fortsetzen(a)
    const faellig = faelligeBuchungen([weiter], Date.now(), bestand.bewertungen ?? [])          // z. B. ein Termin von heute
    await auftraegeSichern([faellig.auftraege[0] ?? weiter])
    if (faellig.buchungen.length > 0) await buchungenSichern(faellig.buchungen)
  }

  return (
    <>
      <Kopf
        titel="Planung"
        rechts={
          <button className="knopf-symbol" onClick={neu} aria-label="Neuer Dauerauftrag" title="Neuer Dauerauftrag (⌘N)">
            <Plus size={26} strokeWidth={2.2} />
          </button>
        }
      />

      <Sektion>
        <div className="zeile">
          <Segmente werte={ANSICHTEN} wert={ansicht} setzen={setAnsicht} />
        </div>
      </Sektion>

      <div className="planung-wechsel" key={ansicht}>
        {ansicht === 'Daueraufträge'
          ? <AuftraegeInhalt auftraege={bestand.auftraege} bearbeiten={bearbeiten} menueOeffnen={setMenue} />
          : <VorschauInhalt auftraege={bestand.auftraege} monate={monateVoraus} setMonate={setMonateVoraus} bearbeiten={bearbeiten} />}
      </div>

      {menue && (
        <Dialog
          titel={anzeigeTitel(menue)}
          schliessen={() => setMenue(null)}
          knoepfe={[
            { text: 'Bearbeiten', ausfuehren: () => bearbeiten(menue) },
            ...(istBeendet(menue) ? [] : menue.pausiert
              ? [{ text: 'Fortsetzen', ausfuehren: () => void fortsetzenUndEintragen(menue) }]
              : [{ text: 'Pausieren', ausfuehren: () => void pausieren(menue) }]),
          ]}
        />
      )}

      <DauerauftragFormular
        auftrag={formular.auftrag}
        offen={formular.offen}
        schliessen={() => setFormular((f) => ({ ...f, offen: false }))}
      />
    </>
  )
}

// MARK: Daueraufträge

function AuftraegeInhalt({ auftraege, bearbeiten, menueOeffnen }: {
  auftraege: Dauerauftrag[]
  bearbeiten: (a: Dauerauftrag) => void
  menueOeffnen: (a: Dauerauftrag) => void
}) {
  const { bestand } = useDaten()
  const { aktive, pausierte, beendete } = abschnitte(auftraege)
  const { einnahmen, ausgaben, sparen } = monatsSumme(aktive, bestand.konten)
  const saldo = einnahmen - ausgaben

  return (
    <>
      {auftraege.length === 0 && (
        <Leer
          symbol={<CalendarClock size={44} strokeWidth={1.6} />}
          titel="Noch keine Daueraufträge"
          text="Lege regelmäßige Einnahmen und Ausgaben an – z. B. Gehalt, Miete, Abos oder Versicherungen. Sie werden zum Termin automatisch eingetragen."
        />
      )}

      {aktive.length > 0 && (
        <Sektion
          titel="Pro Monat (umgerechnet)"
          fuss="Alle aktiven Daueraufträge auf einen Monat umgerechnet – z. B. zählt eine jährliche Versicherung mit einem Zwölftel."
        >
          <WertZeile titel="Einnahmen">+ {euro(einnahmen)}</WertZeile>
          <WertZeile titel="Ausgaben">− {euro(ausgaben)}</WertZeile>
          <WertZeile titel="Saldo">
            <span className={`fett ${saldo >= 0 ? 'gruen' : 'rot'}`}>{euro(saldo)}</span>
          </WertZeile>
          {sparen !== 0 && (
            <WertZeile titel={sparen > 0 ? 'Sparen' : 'Entnehmen'}><span className="akzent">{euro(Math.abs(sparen))}</span></WertZeile>
          )}
        </Sektion>
      )}

      {([['Aktiv', aktive], ['Pausiert', pausierte], ['Beendet', beendete]] as const).map(([titel, liste]) =>
        liste.length > 0 && (
          <Sektion key={titel} titel={titel}>
            {liste.map((a) => (
              <AuftragZeile key={a.kennung} auftrag={a} oeffnen={() => bearbeiten(a)} menue={() => menueOeffnen(a)} />
            ))}
          </Sektion>
        ),
      )}
    </>
  )
}

/** Zeile eines Dauerauftrags – Tippen bearbeitet, Rechtsklick / langes Drücken öffnet das Menü */
function AuftragZeile({ auftrag, oeffnen, menue }: { auftrag: Dauerauftrag; oeffnen: () => void; menue: () => void }) {
  const { bestand } = useDaten()
  const kat = symbolFuer(bestand.kategorien, auftrag)
  const ziel = umbuchungZiel(auftrag, bestand.konten)
  const beendet = istBeendet(auftrag)
  const timer = useRef<number | null>(null)
  const langGedrueckt = useRef(false)

  const abbrechen = () => { if (timer.current !== null) { clearTimeout(timer.current); timer.current = null } }
  useEffect(() => abbrechen, [])

  return (
    <button
      className={`zeile zeile-knopf auftrag-zeile ${beendet || auftrag.pausiert ? 'blass' : ''}`}
      onClick={() => { if (langGedrueckt.current) { langGedrueckt.current = false; return } oeffnen() }}
      onContextMenu={(e) => { e.preventDefault(); abbrechen(); menue() }}
      onPointerDown={(e) => {
        langGedrueckt.current = false
        if (e.pointerType === 'mouse') return
        abbrechen()
        timer.current = window.setTimeout(() => { langGedrueckt.current = true; timer.current = null; menue() }, 500)
      }}
      onPointerUp={abbrechen}
      onPointerLeave={abbrechen}
      onPointerCancel={abbrechen}
    >
      <KategorieSymbol kategorie={kat} />
      <span className="auftrag-text wachsen">
        <span className="auftrag-titel">
          <span className="abschneiden">{anzeigeTitel(auftrag)}</span>
          {auftrag.pausiert && <CirclePause size={14} className="pause-symbol" aria-label="Pausiert" />}
        </span>
        <span className="klein zweit abschneiden">{ziel ? `${ziel} · ` : ''}{statusText(auftrag)}</span>
      </span>
      <span className="auftrag-rechts">
        <span className={`zahl ${betragFarbe(auftrag)}`}>{betragMitVorzeichen(auftrag)}</span>
        <span className="winzig zweit">{rhythmusText(auftrag)}</span>
      </span>
    </button>
  )
}

// MARK: Vorschau

function VorschauInhalt({ auftraege, monate, setMonate, bearbeiten }: {
  auftraege: Dauerauftrag[]
  monate: Zeitraum
  setMonate: (m: Zeitraum) => void
  bearbeiten: (a: Dauerauftrag) => void
}) {
  const gruppen = vorschau(auftraege, Number(monate))

  return (
    <>
      <Sektion fuss="Alle geplanten Buchungen ab heute, die noch nicht eingetragen sind.">
        <div className="zeile">
          <Segmente werte={ZEITRAEUME} wert={monate} setzen={setMonate} titel={(m) => (m === '1' ? '1 Monat' : `${m} Monate`)} />
        </div>
      </Sektion>

      {gruppen.length === 0 && (
        <Sektion>
          <div className="zeile zweit">Keine geplanten Buchungen in diesem Zeitraum.</div>
        </Sektion>
      )}

      {gruppen.map((g) => (
        <section className="sektion" key={g.monat}>
          <h2 className="vorschau-kopf">
            <span>{new Date(g.monat).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}</span>
            <span className={`zahl ${g.saldo >= 0 ? 'gruen' : 'rot'}`}>{euro(g.saldo)}</span>
          </h2>
          <div className="sektion-inhalt">
            {g.termine.map((t) => (
              <GeplantZeile key={`${t.auftrag.kennung}-${t.datum}`} termin={t} oeffnen={() => bearbeiten(t.auftrag)} />
            ))}
          </div>
        </section>
      ))}
    </>
  )
}

/** Ein geplanter, noch nicht eingetragener Termin (etwas blasser dargestellt) */
function GeplantZeile({ termin, oeffnen }: { termin: GeplanterTermin; oeffnen: () => void }) {
  const { bestand } = useDaten()
  const a = termin.auftrag
  const kat = symbolFuer(bestand.kategorien, a)
  const ziel = umbuchungZiel(a, bestand.konten)
  const datum = new Date(termin.datum).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' })

  return (
    <button className="zeile zeile-knopf" onClick={oeffnen}>
      <span className="geplant-symbol" style={{ color: kat?.farbe ?? '#8E8E93' }}>
        <KategorieSymbol kategorie={kat} />
      </span>
      <span className="auftrag-text wachsen">
        <span className="abschneiden">{anzeigeTitel(a)}</span>
        <span className="klein zweit abschneiden">{datum} · {ziel ?? rhythmusText(a)}</span>
      </span>
      <span className={`zahl blass-betrag ${betragFarbe(a)}`}>{betragMitVorzeichen(a)}</span>
    </button>
  )
}
