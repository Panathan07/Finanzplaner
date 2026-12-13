/** Monatsansicht – Port von MonatsView.swift */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  CalendarClock, ChevronLeft, ChevronRight, Circle, CircleArrowDown, CircleArrowUp, CircleCheck, Copy, Inbox, Pencil,
  PiggyBank, Plus, SlidersHorizontal, Trash,
} from 'lucide-react'
import { useAktionen, useTeile } from '../daten/DatenKontext'
import { vorlageEintragen } from '../anwendung/buchungen'
import { GIROKONTO, istUmbuchung, summe, type Buchung, type Dauerauftrag, type Vorlage } from '../daten/modelle'
import { euro, type Cent } from '../logik/geld'
import { gleicherMonat, monatsAnfang, monatsEnde, plusMonate } from '../logik/datum'
import { geplanteTermine } from '../logik/planer'
import { gespartNachKonto, gespartNachZiel } from '../logik/depot'
import { gespart, kontoListe, kontostand, sparquote, wirkung } from '../logik/konten'
import { Dialog } from '../komponenten/Dialog'
import { findeKategorie, Symbol } from '../komponenten/KategorieSymbol'
import { Kopf, Leer, Sektion } from '../komponenten/Liste'
import { DauerauftragFormular } from './planung/DauerauftragFormular'
import { AusgabenRing } from './monat/AusgabenRing'
import { BuchungFormular } from './monat/BuchungFormular'
import { BuchungZeile, GeplantZeile } from './monat/BuchungZeile'
import { KategorieDetail, KategorieUebersicht } from './monat/KategorieUebersicht'
import { VorlagenVerwaltung } from './monat/Vorlagen'
import { KontextMenue, Wischzeile, type MenuePunkt } from './monat/Wischzeile'
import { EIGENES_WISCHEN, useSeitlichWischen } from '../komponenten/seitlichWischen'
import {
  kategorieSummen, loeschenText, loeschenTitel, monatsTitel, nachTagen, saldo, standardDatum,
  tagesTitel, vorlagenMenueText, vorlagenSortiert,
} from '../logik/monatHilfen'
import './monat/monat.css'
import { nachOben, useTab } from '../komponenten/TabSeiten'

interface FormularZustand {
  buchung: Buchung | null
  vorlage: Vorlage | null
}

const istMac = () => typeof window !== 'undefined' && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches

export function MonatsAnsicht() {
  const bestand = useTeile('buchungen', 'auftraege', 'vorlagen', 'kategorien', 'konten', 'wertpapiere', 'bewertungen')
  const { ausfuehren, buchungenLoeschen } = useAktionen()
  const tabInfo = useTab()

  const [monat, setMonat] = useState(() => monatsAnfang(Date.now()))
  const [richtung, setRichtung] = useState(0)
  const [formular, setFormular] = useState<FormularZustand | null>(null)
  const [formularNummer, setFormularNummer] = useState(0)
  const [vorlagenVerwalten, setVorlagenVerwalten] = useState(false)
  const [vorlagenMenue, setVorlagenMenue] = useState<{ x: number; y: number } | null>(null)
  const [auftragBearbeiten, setAuftragBearbeiten] = useState<Dauerauftrag | null>(null)
  const [detail, setDetail] = useState<string | null>(null)
  const scrollVorher = useRef(0)

  // Auswahlmodus: mehrere Buchungen auf einmal löschen
  const [auswahlModus, setAuswahlModus] = useState(false)
  const [ausgewaehlt, setAusgewaehlt] = useState<ReadonlySet<string>>(new Set())
  const [mehrfachFragen, setMehrfachFragen] = useState(false)

  const buchungen = useMemo(() => bestand.buchungen.filter((b) => gleicherMonat(b.datum, monat)), [bestand.buchungen, monat])
  const ausgabenListe = useMemo(() => buchungen.filter((b) => b.typ === 'Ausgabe' && !istUmbuchung(b)), [buchungen])
  const einnahmen = summe(buchungen, 'Einnahme')
  const ausgaben = summe(buchungen, 'Ausgabe')
  const tage = useMemo(() => nachTagen(buchungen), [buchungen])
  /** Noch nicht eingetragene Termine aus Daueraufträgen in diesem Monat */
  const geplant = useMemo(() => geplanteTermine(bestand.auftraege, monat, monatsEnde(monat)), [bestand.auftraege, monat])
  const vorlagen = useMemo(() => vorlagenSortiert(bestand.vorlagen), [bestand.vorlagen])
  const ausgewaehlteBuchungen = buchungen.filter((b) => ausgewaehlt.has(b.kennung))
  const anzahlGewaehlt = ausgewaehlteBuchungen.length

  // MARK: Aktionen

  const neueBuchung = (vorlage: Vorlage | null = null) => {
    setFormularNummer((n) => n + 1)
    setFormular({ buchung: null, vorlage })
  }
  const bearbeiten = (b: Buchung) => {
    setFormularNummer((n) => n + 1)
    setFormular({ buchung: b, vorlage: null })
  }

  const zusammenfassung = useRef<HTMLDivElement>(null)
  const wechsle = (wert: number) => {
    setRichtung(wert)
    setMonat((m) => monatsAnfang(plusMonate(m, wert)))
    setAusgewaehlt(new Set())
  }
  useSeitlichWischen(zusammenfassung, wechsle)
  const zumAktuellenMonat = () => {
    const jetzt = monatsAnfang(Date.now())
    setRichtung(jetzt > monat ? 1 : -1)
    setMonat(jetzt)
    setAusgewaehlt(new Set())
  }

  const auswahlStarten = (b: Buchung | null) => {
    setAusgewaehlt(new Set(b ? [b.kennung] : []))
    setAuswahlModus(true)
  }
  const auswahlBeenden = () => {
    setAuswahlModus(false)
    setAusgewaehlt(new Set())
  }
  const umschalten = (b: Buchung) => {
    setAusgewaehlt((alt) => {
      const neu = new Set(alt)
      if (neu.has(b.kennung)) neu.delete(b.kennung)
      else neu.add(b.kennung)
      return neu
    })
  }
  const tagUmschalten = (liste: Buchung[]) => {
    const ids = liste.map((b) => b.kennung)
    setAusgewaehlt((alt) => {
      const neu = new Set(alt)
      if (ids.every((id) => neu.has(id))) ids.forEach((id) => neu.delete(id))
      else ids.forEach((id) => neu.add(id))
      return neu
    })
  }
  const alleGewaehlt = buchungen.length > 0 && anzahlGewaehlt === buchungen.length

  const mehrereLoeschen = () => {
    const weg = ausgewaehlteBuchungen.map((b) => b.kennung)
    auswahlBeenden()
    void buchungenLoeschen(weg)
  }

  /** Trägt eine Vorlage ein: mit Betrag sofort, ohne Betrag (oder mit fehlendem Konto) über das vorausgefüllte Formular. */
  const ausVorlage = (v: Vorlage) => {
    const r = vorlageEintragen(v, standardDatum(monat), bestand)   // fehlt ein Konto der Vorlage: Formular öffnen
    void ausfuehren(r.aenderung)
    if (!r.buchung) neueBuchung(r.vorlage)
  }

  const vorlagenMenueOeffnen = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    setVorlagenMenue({ x: r.right - 260, y: r.bottom + 6 })
  }

  const detailOeffnen = (kategorie: string) => {
    scrollVorher.current = tabInfo.scroller.current?.scrollTop ?? 0
    setDetail(kategorie)
    nachOben(tabInfo.scroller)
  }

  // MARK: Tastatur (Mac): ⌘N neue Buchung, ⌘⇧A auswählen, Entf löschen, Esc fertig

  const tasten = useRef<(e: KeyboardEvent) => void>(() => {})
  tasten.current = (e: KeyboardEvent) => {
    if (!tabInfo.aktiv) return
    if (document.body.classList.contains('blatt-offen') || document.querySelector('.dialog-hintergrund, .menue-hintergrund')) return
    const ziel = e.target as HTMLElement | null
    if (ziel && /^(INPUT|TEXTAREA|SELECT)$/.test(ziel.tagName)) return
    const befehl = e.metaKey || e.ctrlKey
    const taste = e.key.toLowerCase()
    if (befehl && !e.shiftKey && taste === 'n') {
      e.preventDefault()
      if (!auswahlModus) neueBuchung()
    } else if (befehl && e.shiftKey && taste === 'a') {
      e.preventDefault()
      if (!auswahlModus && buchungen.length > 0) auswahlStarten(null)
    } else if (auswahlModus && e.key === 'Escape') {
      auswahlBeenden()
    } else if (auswahlModus && (e.key === 'Delete' || e.key === 'Backspace') && anzahlGewaehlt > 0) {
      e.preventDefault()
      setMehrfachFragen(true)
    }
  }
  useEffect(() => {
    const h = (e: KeyboardEvent) => tasten.current(e)
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  // MARK: Kategorie-Detail (wie NavigationLink)

  const detailSumme = detail ? kategorieSummen(ausgabenListe).find((s) => s.kategorie === detail) : undefined
  useLayoutEffect(() => {
    if (detail === null) nachOben(tabInfo.scroller, scrollVorher.current)
  }, [detail])

  const blaetter = (
    <>
      <BuchungFormular
        key={formularNummer}
        offen={formular !== null}
        buchung={formular?.buchung ?? null}
        vorlage={formular?.vorlage ?? null}
        standardDatum={standardDatum(monat)}
        schliessen={() => setFormular(null)}
      />
      <VorlagenVerwaltung offen={vorlagenVerwalten} schliessen={() => setVorlagenVerwalten(false)} />
      <DauerauftragFormular
        key={auftragBearbeiten?.kennung ?? 'kein-auftrag'}
        auftrag={auftragBearbeiten}
        offen={auftragBearbeiten !== null}
        schliessen={() => setAuftragBearbeiten(null)}
      />
    </>
  )

  if (detail !== null && detailSumme) {
    return (
      <>
        <KategorieDetail summe={detailSumme} zurueck={() => setDetail(null)} zurueckText="Finanzplaner" />
        {blaetter}
      </>
    )
  }

  // MARK: Werkzeugleiste

  const leiste = auswahlModus ? (
    <>
      <button className="link kopf-knopf-text" onClick={() => setAusgewaehlt(alleGewaehlt ? new Set() : new Set(buchungen.map((b) => b.kennung)))}>
        {alleGewaehlt ? 'Keine auswählen' : 'Alle auswählen'}
      </button>
      <button className="link fett kopf-knopf-text" onClick={auswahlBeenden}>Fertig</button>
    </>
  ) : (
    <>
      <button className="kopf-knopf" aria-label="Buchungen auswählen" title="Buchungen auswählen (⌘⇧A)" disabled={buchungen.length === 0} onClick={() => auswahlStarten(null)}>
        <CircleCheck size={22} />
      </button>
      <button className="kopf-knopf" aria-label="Vorlagen" title="Vorlagen" aria-haspopup="menu" onClick={vorlagenMenueOeffnen}>
        <Copy size={21} />
      </button>
      <button className="kopf-knopf" aria-label="Neue Buchung" title="Neue Buchung (⌘N)" onClick={() => neueBuchung()}>
        <Plus size={26} />
      </button>
    </>
  )

  const vorlagenPunkte: MenuePunkt[] = [
    ...vorlagen.map((v) => {
      const kat = findeKategorie(bestand.kategorien, v.kategorie, v.typ)
      return { text: vorlagenMenueText(v), symbol: <Symbol name={kat?.symbol ?? 'circle-help'} groesse={16} />, ausfuehren: () => ausVorlage(v) }
    }),
    { text: 'Vorlagen verwalten …', symbol: <SlidersHorizontal size={16} />, ausfuehren: () => setVorlagenVerwalten(true), trenner: vorlagen.length > 0 },
  ]

  // Geplante Termine aus Daueraufträgen (noch nicht eingetragen)
  const planEin = geplant.filter((t) => t.auftrag.typ === 'Einnahme' && !istUmbuchung(t.auftrag)).reduce((s, t) => s + t.auftrag.betrag, 0)
  const planAus = geplant.filter((t) => t.auftrag.typ === 'Ausgabe' && !istUmbuchung(t.auftrag)).reduce((s, t) => s + t.auftrag.betrag, 0)
  const prognose = einnahmen - ausgaben + planEin - planAus
  // Mit eingetragenem Stand des Girokontos: voraussichtlicher Kontostand statt Saldo (nur im laufenden Monat)
  const giro = kontoListe(bestand.konten).find((k) => k.kennung === GIROKONTO)!
  const giroHeute = gleicherMonat(Date.now(), monat) ? kontostand(giro, bestand.buchungen) : null
  const giroPrognose = giroHeute === null ? null
    : giroHeute + geplant.reduce((s, t) => s + wirkung(t.auftrag, GIROKONTO), 0)
  const gespartBetrag = gespart(buchungen, bestand.konten)
  // Aufteilung „Tagesgeld 200 € · Depot 150 €“, sobald es mehr als ein Ziel gibt
  const aufteilung = gespartNachKonto(gespartNachZiel(buchungen, bestand.konten, bestand), bestand.konten)

  const animation = richtung > 0 ? 'monat-von-rechts' : richtung < 0 ? 'monat-von-links' : ''

  return (
    <div className={auswahlModus ? 'monat-auswahl' : ''}>
      <Kopf titel={auswahlModus ? `${anzahlGewaehlt} ausgewählt` : 'Finanzplaner'} rechts={leiste} />

      {/* Seitlich wischen wechselt hier den Monat, nicht den Tab */}
      <div ref={zusammenfassung} className="monat-wischbereich" {...{ [EIGENES_WISCHEN]: '' }}>
      <Sektion>
        <div className="zeile monats-waehler">
          <button className="kopf-knopf" aria-label="Vorheriger Monat" onClick={() => wechsle(-1)}><ChevronLeft size={22} /></button>
          <div className="monats-titel">
            <span key={monat} className={`fett ${animation}`}>{monatsTitel(monat)}</span>
            {!gleicherMonat(Date.now(), monat) && (
              <button className="link klein einblenden-kurz" onClick={zumAktuellenMonat}>Zum aktuellen Monat</button>
            )}
          </div>
          <button className="kopf-knopf" aria-label="Nächster Monat" onClick={() => wechsle(1)}><ChevronRight size={22} /></button>
        </div>
        <div className="zeile">
          <ZusammenfassungKarte einnahmen={einnahmen} ausgabenListe={ausgabenListe} gespart={gespartBetrag} aufteilung={aufteilung} />
        </div>
      </Sektion>
      </div>

      <div key={monat} className={animation}>
        {ausgabenListe.length > 0 && (
          <Sektion titel="Ausgaben nach Kategorie">
            <KategorieUebersicht ausgaben={ausgabenListe} waehlen={auswahlModus ? undefined : (s) => detailOeffnen(s.kategorie)} />
          </Sektion>
        )}

        {buchungen.length === 0 && (
          <Leer
            symbol={<Inbox size={44} strokeWidth={1.6} />}
            titel="Noch keine Buchungen"
            text={istMac()
              ? 'Klicke auf + oder drücke ⌘N, um eine Einnahme oder Ausgabe hinzuzufügen.'
              : 'Tippe auf +, um eine Einnahme oder Ausgabe hinzuzufügen.'}
          />
        )}

        {geplant.length > 0 && (
          <section className="sektion">
            <h2 className="sektion-titel monat-kopfzeile">
              <span className="mit-symbol"><CalendarClock size={14} /> Geplant</span>
              <span className="zahl">{euro(planEin - planAus)}</span>
            </h2>
            <div className="sektion-inhalt">
              {geplant.map((t) => (
                <button
                  key={`${t.auftrag.kennung}-${t.datum}`}
                  className="zeile zeile-knopf"
                  disabled={auswahlModus}
                  onClick={() => setAuftragBearbeiten(t.auftrag)}
                >
                  <GeplantZeile termin={t} />
                </button>
              ))}
            </div>
            <p className="sektion-fuss">
              {giroPrognose !== null
                ? `Voraussichtlicher Stand des Girokontos am Monatsende: ${euro(giroPrognose)}`
                : `Voraussichtlicher Saldo am Monatsende: ${euro(prognose)}`}
            </p>
          </section>
        )}

        {/* Alle Buchungen nach Tag gruppiert, neuester Tag oben */}
        {tage.map((gruppe) => {
          const tagAlle = gruppe.buchungen.every((b) => ausgewaehlt.has(b.kennung))
          return (
            <section className="sektion" key={gruppe.tag}>
              <h2 className="sektion-titel monat-kopfzeile tages-kopf">
                <span>{tagesTitel(gruppe.tag)}</span>
                {auswahlModus ? (
                  <button className="link einblenden-kurz" onClick={() => tagUmschalten(gruppe.buchungen)}>{tagAlle ? 'Keine' : 'Alle'}</button>
                ) : (
                  <span className="zahl zweit">{euro(saldo(gruppe.buchungen))}</span>
                )}
              </h2>
              <div className="sektion-inhalt">
                {gruppe.buchungen.map((b) => {
                  const an = ausgewaehlt.has(b.kennung)
                  return (
                    <Wischzeile
                      key={b.kennung}
                      gesperrt={auswahlModus}
                      onClick={() => (auswahlModus ? umschalten(b) : bearbeiten(b))}
                      langDruecken={() => auswahlStarten(b)}
                      menue={[
                        { text: 'Bearbeiten', symbol: <Pencil size={16} />, ausfuehren: () => bearbeiten(b) },
                        { text: 'Auswählen', symbol: <CircleCheck size={16} />, ausfuehren: () => auswahlStarten(b) },
                        { text: 'Löschen', symbol: <Trash size={16} />, destruktiv: true, ausfuehren: () => void buchungenLoeschen([b.kennung]) },
                      ]}
                    >
                      {auswahlModus && (
                        <span className={`auswahl-kreis ${an ? 'an' : ''}`} aria-hidden>
                          {an ? <CircleCheck size={24} fill="var(--akzent)" color="var(--flaeche)" /> : <Circle size={24} />}
                        </span>
                      )}
                      <BuchungZeile buchung={b} zeigeDatum={false} />
                    </Wischzeile>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>

      {auswahlModus && (
        <div className="auswahl-leiste">
          <button className="auswahl-loeschen" disabled={anzahlGewaehlt === 0} onClick={() => setMehrfachFragen(true)}>
            <Trash size={18} /> {anzahlGewaehlt === 0 ? 'Löschen' : `Löschen (${anzahlGewaehlt})`}
          </button>
        </div>
      )}

      {mehrfachFragen && anzahlGewaehlt > 0 && (
        <Dialog
          titel={loeschenTitel(anzahlGewaehlt)}
          text={loeschenText(ausgewaehlteBuchungen)}
          schliessen={() => setMehrfachFragen(false)}
          knoepfe={[{ text: 'Löschen', destruktiv: true, ausfuehren: mehrereLoeschen }]}
        />
      )}

      {vorlagenMenue && (
        <KontextMenue
          ort={vorlagenMenue}
          ueberschrift={vorlagen.length > 0 ? 'Aus Vorlage eintragen' : undefined}
          punkte={vorlagenPunkte}
          schliessen={() => setVorlagenMenue(null)}
        />
      )}

      {blaetter}
    </div>
  )
}

/** Zusammenfassung oben: Ringdiagramm der Ausgaben links, Zahlen rechts. */
function ZusammenfassungKarte({ einnahmen, ausgabenListe, gespart: gespartBetrag, aufteilung }: {
  einnahmen: Cent; ausgabenListe: Buchung[]; gespart: Cent; aufteilung: { kennung: string; name: string; betrag: Cent }[]
}) {
  const ausgaben = ausgabenListe.reduce((s, b) => s + b.betrag, 0)
  const saldoWert = einnahmen - ausgaben
  const quote = sparquote(gespartBetrag, einnahmen)
  return (
    <div className="zusammenfassung">
      <AusgabenRing ausgaben={ausgabenListe} einnahmen={einnahmen} />
      <div className="kennzahlen">
        <div className="kennzahl">
          <span className="mit-symbol gruen"><CircleArrowDown size={16} /> Einnahmen</span>
          <span className="zahl fett">{euro(einnahmen)}</span>
        </div>
        <div className="kennzahl">
          <span className="mit-symbol rot"><CircleArrowUp size={16} /> Ausgaben</span>
          <span className="zahl fett">{euro(ausgaben)}</span>
        </div>
        {gespartBetrag !== 0 && (
          <div className="kennzahl" title="Umbuchungen auf Tagesgeld oder Depot – zählen nicht als Ausgabe">
            <span className="mit-symbol akzent"><PiggyBank size={16} /> {gespartBetrag > 0 ? 'Gespart' : 'Entnommen'}</span>
            <span className="zahl fett">
              {euro(Math.abs(gespartBetrag))}
              {quote !== null && gespartBetrag > 0 && <span className="klein zweit sparquote"> · {Math.round(quote * 100)} %</span>}
            </span>
          </div>
        )}
        {gespartBetrag !== 0 && aufteilung.length > 1 && (
          <div className="klein zweit gespart-aufteilung">
            {aufteilung.map((a) => `${a.name} ${a.betrag < 0 ? '−' : ''}${euro(Math.abs(a.betrag))}`).join(' · ')}
          </div>
        )}
        <hr className="trennlinie" />
        <div>
          <div className="klein zweit">Saldo</div>
          <div className={`saldo zahl ${saldoWert >= 0 ? 'gruen' : 'rot'}`}>{euro(saldoWert)}</div>
        </div>
      </div>
    </div>
  )
}
