/** Formular zum Anlegen (buchung = null) oder Bearbeiten einer Buchung – Port von BuchungFormView.swift */
import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarClock, CircleCheck, Copy, Minus, Pencil, Plus, Sparkles, Trash } from 'lucide-react'
import { useDaten, useWert } from '../../daten/DatenKontext'
import {
  anzeigeTitel, buchungsTypen, GIROKONTO, istUmbuchung, kontoVon, neueKennung, UMBUCHUNG, type Buchung, type BuchungsTyp,
  type Dauerauftrag, type Einheit, type EndeArt, type Vorlage, type Zeitpunkt,
} from '../../daten/modelle'
import { stueckAusText, stueckText } from '../../logik/depot'
import { artVon, kontoListe } from '../../logik/konten'
import { betragBereinigen, betragFuerFeld } from '../../logik/betrag'
import { ausIsoTag, isoTag, plusJahre, tagesAnfang } from '../../logik/datum'
import { centAusText, euro } from '../../logik/geld'
import { kategorieAnlegen, listeFuer } from '../../logik/kategorien'
import {
  beschreibung, einheitText, endeArtTitel, faelligeBuchungen, rhythmusVorlagen, type RhythmusVorlage, type Terminplan,
} from '../../logik/planer'
import {
  ABGELEHNT_SCHLUESSEL, abgelehntAlsListe, ablehnen, verlaufAus, vorschlagen, type Grund,
} from '../../logik/vorschlag'
import { Dialog } from '../../komponenten/Dialog'
import { Feld, Segmente, ZeilenKnopf } from '../../komponenten/Felder'
import { Symbol } from '../../komponenten/KategorieSymbol'
import { LadeAnzeige, zeichnenLassen } from '../../komponenten/LadeAnzeige'
import { Sektion, Zeile } from '../../komponenten/Liste'
import { Sheet } from '../../komponenten/Sheet'
import { KategorieAuswahl, standardKategorie } from './KategorieAuswahl'
import { VorlagenLeiste } from './Vorlagen'
import { alsVorlage, tagSetzen, vorlagenSortiert } from '../../logik/monatHilfen'
import './monat.css'

export interface BuchungFormularProps {
  offen: boolean
  buchung: Buchung | null
  /** Datum für neue Buchungen */
  standardDatum?: Zeitpunkt
  /** füllt das Formular für eine neue Buchung vorab aus */
  vorlage?: Vorlage | null
  schliessen: () => void
}

export function BuchungFormular(props: BuchungFormularProps) {
  if (!props.offen) return null
  return <Inhalt {...props} />
}

interface NeuVorschlag { name: string; symbol: string }

const ENDE_ARTEN: EndeArt[] = ['nie', 'datum', 'anzahl']
type Art = BuchungsTyp | 'Umbuchung'
const EINHEITEN: Einheit[] = ['tage', 'wochen', 'monate', 'jahre']

function Inhalt({ buchung, standardDatum = Date.now(), vorlage = null, schliessen }: BuchungFormularProps) {
  const { bestand, buchungenSichern, buchungenLoeschen, auftraegeSichern, vorlagenSichern, kategorienSetzen } = useDaten()
  const [abgelehntListe, setAbgelehntListe] = useWert<string[]>(ABGELEHNT_SCHLUESSEL, [])
  const vorlagen = useMemo(() => vorlagenSortiert(bestand.vorlagen), [bestand.vorlagen])

  const startTyp = buchung?.typ ?? vorlage?.typ ?? 'Ausgabe'
  const [typ, setTyp] = useState<BuchungsTyp>(startTyp)
  // Konten: Umbuchung (z. B. Giro → Tagesgeld) und Konto der Buchung – nur, wenn es mehr als das Girokonto gibt
  const konten = useMemo(() => kontoListe(bestand.konten).filter((k) => !k.archiviert || k.kennung === buchung?.konto || k.kennung === buchung?.gegenkonto), [bestand.konten, buchung])
  const mehrereKonten = konten.length > 1
  const [umbuchung, setUmbuchung] = useState(buchung ? istUmbuchung(buchung) : false)
  const [konto, setKonto] = useState(buchung ? kontoVon(buchung) : GIROKONTO)
  const [gegenkonto, setGegenkonto] = useState(
    buchung?.gegenkonto ?? konten.find((k) => k.art === 'tagesgeld')?.kennung ?? konten.find((k) => k.kennung !== GIROKONTO)?.kennung ?? GIROKONTO,
  )
  const art: Art = umbuchung ? 'Umbuchung' : typ
  const arten: Art[] = mehrereKonten || umbuchung ? [...buchungsTypen, 'Umbuchung'] : buchungsTypen
  const [betragText, setBetragText] = useState(
    buchung ? betragFuerFeld(buchung.betrag) : vorlage?.betrag != null ? betragFuerFeld(vorlage.betrag) : '',
  )
  const [titel, setTitel] = useState(buchung?.titel ?? vorlage?.titel ?? '')
  const [kategorie, setKategorie] = useState(buchung?.kategorie ?? vorlage?.kategorie ?? standardKategorie(bestand.kategorien, startTyp))
  const [datum, setDatum] = useState<Zeitpunkt>(buchung?.datum ?? standardDatum)
  const [notiz, setNotiz] = useState(buchung?.notiz ?? vorlage?.notiz ?? '')
  const [wiederkehrend, setWiederkehrend] = useState(buchung?.wiederkehrend ?? vorlage?.wiederkehrend ?? false)
  const [gewaehlteVorlage, setGewaehlteVorlage] = useState<string | null>(vorlage?.kennung ?? null)

  // Depot: Kauf/Verkauf (Umbuchung mit einem Depot) oder Dividende – Wertpapier, Stück und Gewinn sind optional
  const [wertpapier, setWertpapier] = useState<string | null>(buchung?.wertpapier ?? null)
  const startStueck = buchung?.stueck ? stueckText(buchung.stueck) : ''
  const [stueckFeld, setStueckFeld] = useState(startStueck)
  const [gewinnText, setGewinnText] = useState(buchung?.gewinn != null ? betragFuerFeld(Math.abs(buchung.gewinn)) : '')
  const [verlust, setVerlust] = useState((buchung?.gewinn ?? 0) < 0)
  const depot = !umbuchung ? null
    : artVon(gegenkonto, bestand.konten) === 'depot' ? gegenkonto
    : artVon(konto, bestand.konten) === 'depot' ? konto : null
  const verkauf = depot !== null && depot === konto
  const dividende = !umbuchung && typ === 'Einnahme' && kategorie === 'Zinsen & Dividenden'
  const papiere = (bestand.wertpapiere ?? []).filter((w) =>
    (depot ? w.depot === depot : dividende) && (!w.archiviert || w.kennung === wertpapier))
  const papier = papiere.some((w) => w.kennung === wertpapier) ? wertpapier : null
  const stueck = depot && papier && stueckFeld.trim() !== '' ? stueckAusText(stueckFeld) : null
  const stueckFalsch = depot !== null && papier !== null && stueckFeld.trim() !== '' && stueck === null
  const gewinnBetrag = verkauf && gewinnText.trim() !== '' ? (gewinnText.trim().match(/^0+(,0*)?$/) ? 0 : centAusText(gewinnText)) : null
  const gewinnFalsch = verkauf && gewinnText.trim() !== '' && gewinnBetrag === null

  // Wiederholung → legt beim Sichern einen Dauerauftrag an
  const [wiederholung, setWiederholung] = useState<RhythmusVorlage>('nie')
  const [intervall, setIntervall] = useState(1)
  const [einheit, setEinheit] = useState<Einheit>('monate')
  const [endeArt, setEndeArt] = useState<EndeArt>('nie')
  const [ende, setEnde] = useState<Zeitpunkt>(() => plusJahre(tagesAnfang(buchung?.datum ?? standardDatum), 1))
  const [anzahl, setAnzahl] = useState(12)

  const [ladeText, setLadeText] = useState<string | null>(null)
  const [vorlageGespeichert, setVorlageGespeichert] = useState(false)
  const [loeschenFragen, setLoeschenFragen] = useState(false)
  const [fokus, setFokus] = useState<'betrag' | 'bezeichnung' | null>(null)
  const betragFeld = useRef<HTMLInputElement>(null)
  const titelFeld = useRef<HTMLInputElement>(null)

  // Kategorie-Vorschlag anhand der Bezeichnung
  const verlauf = useMemo(() => (buchung ? new Map() : verlaufAus(bestand.buchungen)), [])   // nur einmal beim Öffnen einlesen
  /** Kategorie selbst gewählt (oder aus Buchung/Vorlage) → nicht mehr automatisch ändern */
  const [kategorieManuell, setKategorieManuell] = useState(buchung !== null || vorlage !== null)
  /** Zuletzt automatisch gesetzte Kategorie – daran wird eine eigene Auswahl erkannt */
  const [automatischGesetzt, setAutomatischGesetzt] = useState<string | null>(null)
  const [vorschlagGrund, setVorschlagGrund] = useState<Grund | null>(null)
  const [neuVorschlag, setNeuVorschlag] = useState<NeuVorschlag | null>(null)

  const betrag = centAusText(betragText)
  /** Etwas eingegeben, das aber keinen gültigen Betrag ergibt – erst nach Verlassen des Feldes zeigen */
  const betragUngueltig = fokus !== 'betrag' && betragText !== '' && betrag === null
  const gehoertZuDauerauftrag = (buchung?.dauerauftragID ?? null) !== null

  const plan: Terminplan = { start: tagesAnfang(datum), intervall, einheit, endeArt, ende, anzahl }

  useEffect(() => { if (!buchung) betragFeld.current?.focus() }, [buchung])

  // MARK: Kategorie-Vorschlag

  const automatischSetzen = (name: string) => {
    setAutomatischGesetzt(name)
    setKategorie(name)
  }

  const vorschlagAktualisieren = (fuerTyp: BuchungsTyp = typ, fuerTitel: string = titel) => {
    if (kategorieManuell) return
    const standard = standardKategorie(bestand.kategorien, fuerTyp)
    const ergebnis = vorschlagen(fuerTitel, fuerTyp, verlauf, bestand.kategorien, new Set(abgelehntListe))
    if (ergebnis?.art === 'vorhanden') {
      automatischSetzen(ergebnis.name)
      setVorschlagGrund(ergebnis.grund)
      setNeuVorschlag(null)
    } else {
      // Bisherige automatische Wahl passt nicht mehr → zurück zur Standard-Kategorie
      if (automatischGesetzt !== null) automatischSetzen(standard)
      setVorschlagGrund(null)
      setNeuVorschlag(ergebnis?.art === 'neu' ? { name: ergebnis.name, symbol: ergebnis.symbol } : null)
    }
  }

  // Erst nach einer kurzen Tipp-Pause vorschlagen – sonst blitzen Vorschläge für halbe Wörter auf
  const aktuell = useRef(vorschlagAktualisieren)
  aktuell.current = vorschlagAktualisieren
  useEffect(() => {
    const t = window.setTimeout(() => aktuell.current(), 400)
    return () => clearTimeout(t)
  }, [titel])

  const typSetzen = (neu: BuchungsTyp) => {
    setTyp(neu)
    let k = kategorie
    if (!listeFuer(bestand.kategorien, neu).some((x) => x.name === kategorie)) {
      k = standardKategorie(bestand.kategorien, neu)
      if (!kategorieManuell) setAutomatischGesetzt(k)
      setKategorie(k)
    }
    vorschlagAktualisieren(neu)
  }

  const kategorieWaehlen = (neu: string) => {
    setKategorie(neu)
    // Selbst eine andere Kategorie gewählt → ab jetzt nichts mehr automatisch ändern
    if (!kategorieManuell && neu !== automatischGesetzt) {
      setKategorieManuell(true)
      setNeuVorschlag(null)
      setVorschlagGrund(null)
    }
  }

  const vorschlagAnnehmen = (v: NeuVorschlag) => {
    void kategorienSetzen(kategorieAnlegen(bestand.kategorien, v.name, v.symbol, typ))
    automatischSetzen(v.name)
    setVorschlagGrund('bezeichnung')
    setNeuVorschlag(null)
  }

  const vorschlagAblehnen = (v: NeuVorschlag) => {
    setAbgelehntListe(abgelehntAlsListe(ablehnen(new Set(abgelehntListe), v.name)))   // künftig nicht mehr vorschlagen
    setNeuVorschlag(null)
  }

  // MARK: Vorlagen

  const anwenden = (v: Vorlage) => {
    // Kategorie kommt aus der Vorlage – nicht automatisch überschreiben
    setKategorieManuell(true)
    setNeuVorschlag(null)
    setVorschlagGrund(null)
    setTyp(v.typ)
    setKategorie(v.kategorie)
    setTitel(v.titel)
    setNotiz(v.notiz)
    setWiederkehrend(v.wiederkehrend)
    setBetragText(v.betrag !== null ? betragFuerFeld(v.betrag) : '')
    setGewaehlteVorlage(v.kennung)
    void vorlagenSichern([{ ...v, nutzungen: v.nutzungen + 1 }])
    if (v.betrag === null) betragFeld.current?.focus()   // ohne Betrag gleich ins Betragsfeld
  }

  const alsVorlageSpeichern = () => {
    void vorlagenSichern([alsVorlage(bestand.vorlagen, { titel, betrag, typ, kategorie, notiz, wiederkehrend })])
    setVorlageGespeichert(true)
  }

  // MARK: Sichern / Löschen

  const umbuchungUngueltig = (umbuchung && konto === gegenkonto) || stueckFalsch || gewinnFalsch

  /** Depot-Felder: nur gesetzt, wenn sie zutreffen – bei einer bearbeiteten Buchung werden alte Werte gelöscht */
  const depotFelder = (): Partial<Buchung> => {
    const f: Partial<Buchung> = {}
    const gewinn = gewinnBetrag === null ? null : verlust ? -gewinnBetrag : gewinnBetrag
    if (papier !== null || buchung?.wertpapier != null) f.wertpapier = papier
    if (stueck !== null || buchung?.stueck != null) f.stueck = stueck
    if (buchung?.stueckGeschaetzt) f.stueckGeschaetzt = stueck !== null && stueckFeld === startStueck
    if (gewinn !== null || buchung?.gewinn != null) f.gewinn = gewinn
    return f
  }

  const speichernAusfuehren = async () => {
    if (betrag === null || umbuchungUngueltig) return
    const sauberTitel = titel.trim()
    // Umbuchung: immer „Ausgabe“ von `konto` nach `gegenkonto`, eigene Kategorie
    const felder = {
      typ: umbuchung ? 'Ausgabe' as const : typ,
      kategorie: umbuchung ? UMBUCHUNG : kategorie,
      konto: konto === GIROKONTO ? null : konto,
      gegenkonto: umbuchung ? gegenkonto : null,
    }
    let gespeichert: Buchung = buchung
      ? { ...buchung, ...felder, ...depotFelder(), betrag, titel: sauberTitel, datum, notiz, wiederkehrend }
      : { kennung: neueKennung(), titel: sauberTitel, betrag, datum, ...felder, ...depotFelder(), notiz, wiederkehrend, dauerauftragID: null }
    const weitere: Buchung[] = []

    // Wiederholung gewählt → Dauerauftrag anlegen; diese Buchung ist der erste Termin
    if (wiederholung !== 'nie' && !gehoertZuDauerauftrag) {
      const start = tagesAnfang(datum)
      const auftrag: Dauerauftrag = {
        kennung: neueKennung(), titel: sauberTitel, betrag, ...felder, ...(depot && papier ? { wertpapier: papier } : {}), notiz,
        start, intervall, einheit, endeArt, ende, anzahl, pausiert: false, gebuchtBis: start, erstelltAm: Date.now(),
      }
      gespeichert = { ...gespeichert, dauerauftragID: auftrag.kennung, wiederkehrend: false }
      // Liegt das Datum zurück, werden Termine bis heute ergänzt
      const faellig = faelligeBuchungen([auftrag], Date.now(), bestand.bewertungen ?? [])
      weitere.push(...faellig.buchungen)
      await auftraegeSichern([faellig.auftraege[0] ?? auftrag])
    }
    await buchungenSichern([gespeichert, ...weitere])
  }

  const speichern = async () => {
    if (betrag === null || ladeText || umbuchungUngueltig) return
    if (wiederholung === 'nie' || gehoertZuDauerauftrag) {
      void speichernAusfuehren()
      schliessen()
      return
    }
    // Mit Wiederholung werden evtl. viele Termine nachgetragen → Ladekreis zeigen
    setLadeText('Wird gespeichert …')
    await zeichnenLassen()
    await speichernAusfuehren()
    setLadeText(null)
    schliessen()
  }

  const loeschenText = (() => {
    const name = buchung ? anzeigeTitel(buchung) : kategorie
    const summe = buchung ? euro(buchung.betrag) : `${betragText} €`
    let text = `„${name}“ über ${summe} wird endgültig gelöscht.`
    if (gehoertZuDauerauftrag) text += ' Der Dauerauftrag selbst bleibt bestehen.'
    return text
  })()

  const rhythmusWaehlen = (id: RhythmusVorlage) => {
    setWiederholung(id)
    const w = rhythmusVorlagen.find((v) => v.id === id)?.werte
    if (w) { setIntervall(w[0]); setEinheit(w[1]) }
  }

  return (
    <Sheet
      titel={buchung ? 'Bearbeiten' : 'Neue Buchung'}
      offen
      schliessen={schliessen}
      aktion={{ text: 'Sichern', ausfuehren: () => void speichern(), deaktiviert: betrag === null || umbuchungUngueltig }}
    >
      {/* Vorlagen nur beim Anlegen einer neuen Buchung anzeigen */}
      {!buchung && vorlagen.length > 0 && (
        <Sektion titel="Vorlage verwenden">
          <VorlagenLeiste vorlagen={vorlagen} gewaehlt={gewaehlteVorlage} auswahl={anwenden} />
        </Sektion>
      )}

      <Sektion fuss={betragUngueltig ? <span className="rot einblenden-kurz">Bitte einen Betrag größer als 0 eingeben.</span> : undefined}>
        <Zeile>
          <Segmente
            werte={arten}
            wert={art}
            setzen={(a) => { if (a === 'Umbuchung') setUmbuchung(true); else { setUmbuchung(false); typSetzen(a) } }}
          />
        </Zeile>

        {/* Betrag und € direkt nebeneinander, mittig – auch Tippen neben die Zahl öffnet die Eingabe */}
        <div className="zeile betrag-zeile" onClick={() => betragFeld.current?.focus()}>
          <span className="betrag-mass">
            <span className="betrag-spiegel" aria-hidden>{betragText || '0,00'}</span>
            <input
              ref={betragFeld}
              className="betrag-eingabe zahl"
              inputMode="decimal"
              enterKeyHint="next"
              placeholder="0,00"
              aria-label="Betrag"
              value={betragText}
              onChange={(e) => setBetragText(betragBereinigen(e.target.value))}
              onFocus={() => setFokus('betrag')}
              onBlur={() => setFokus((f) => (f === 'betrag' ? null : f))}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); titelFeld.current?.focus() } }}
            />
          </span>
          <span className="betrag-euro zweit">€</span>
        </div>

        {/* Bezeichnung direkt unter dem Betrag – groß, damit sie ins Auge fällt */}
        <Zeile>
          <Pencil size={20} className="zweit bezeichnung-stift" />
          <input
            ref={titelFeld}
            className="eingabe bezeichnung-eingabe"
            placeholder={umbuchung ? 'z. B. Sparrate' : 'Wofür? z. B. Supermarkt'}
            aria-label="Bezeichnung"
            enterKeyHint="done"
            value={titel}
            onChange={(e) => setTitel(e.target.value)}
            onFocus={() => setFokus('bezeichnung')}
            onBlur={() => setFokus((f) => (f === 'bezeichnung' ? null : f))}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) e.currentTarget.blur() }}
          />
        </Zeile>
      </Sektion>

      <Sektion
        fuss={umbuchung && konto === gegenkonto ? <span className="rot einblenden-kurz">Bitte zwei verschiedene Konten wählen.</span>
          : stueckFalsch || gewinnFalsch ? <span className="rot einblenden-kurz">Bitte eine gültige Zahl eingeben.</span>
          : depot ? `${verkauf ? 'Ein Verkauf' : 'Ein Kauf'} ist eine Umbuchung ${verkauf ? 'vom Depot aufs Girokonto' : 'vom Girokonto ins Depot'} – keine Ausgabe, sondern Teil von „Gespart“. Stück${verkauf ? ' und Gewinn' : ''} stehen in der Abrechnung des Brokers; beides ist optional.`
          : dividende && papiere.length > 0 ? 'Mit Wertpapier zählt die Dividende auf der Depot-Seite unter „Zurück aus dem Depot“.'
          : umbuchung ? 'Umbuchungen zwischen eigenen Konten zählen nicht als Einnahme oder Ausgabe – aufs Tagesgeld zählen sie als „Gespart“.'
          : vorschlagGrund && kategorie === automatischGesetzt ? (
          <span className="mit-symbol einblenden-kurz">
            <Sparkles size={13} />
            {vorschlagGrund === 'verlauf' ? 'Kategorie wie bei früheren Buchungen gewählt' : 'Kategorie passend zur Bezeichnung gewählt'}
          </span>
        ) : undefined}
      >
        {umbuchung ? (
          <>
            <Feld titel="Von">
              <select value={konto} aria-label="Von Konto" onChange={(e) => setKonto(e.target.value)}>
                {konten.map((k) => <option key={k.kennung} value={k.kennung}>{k.name}</option>)}
              </select>
            </Feld>
            <Feld titel="Nach">
              <select value={gegenkonto} aria-label="Nach Konto" onChange={(e) => setGegenkonto(e.target.value)}>
                {konten.map((k) => <option key={k.kennung} value={k.kennung}>{k.name}</option>)}
              </select>
            </Feld>
            {papiere.length > 0 && <WertpapierWahl papiere={papiere} wert={papier} setzen={setWertpapier} />}
            {depot && papier && (
              <Feld titel="Stück">
                <input className="zahl feld-zahl" inputMode="decimal" placeholder="optional" aria-label="Stück"
                  value={stueckFeld} onChange={(e) => setStueckFeld(e.target.value.replace(/[^0-9,.]/g, ''))} />
              </Feld>
            )}
            {verkauf && (
              <Feld titel={
                <select className="feld-titel-wahl" value={verlust ? 'v' : 'g'} aria-label="Gewinn oder Verlust" onChange={(e) => setVerlust(e.target.value === 'v')}>
                  <option value="g">Gewinn laut Abrechnung</option>
                  <option value="v">Verlust laut Abrechnung</option>
                </select>
              }>
                <span className="konto-betrag">
                  {verlust && gewinnText !== '' && <span className="rot">−</span>}
                  <input className="zahl feld-zahl" inputMode="decimal" placeholder="optional" aria-label="Gewinn laut Abrechnung"
                    value={gewinnText} onChange={(e) => setGewinnText(betragBereinigen(e.target.value))} />
                  {gewinnText !== '' && <span className="zweit">€</span>}
                </span>
              </Feld>
            )}
          </>
        ) : (
          <>
            <KategorieAuswahl typ={typ} kategorie={kategorie} setzen={kategorieWaehlen} />
            {dividende && papiere.length > 0 && <WertpapierWahl papiere={papiere} wert={papier} setzen={setWertpapier} leer="Keins" />}
            {mehrereKonten && (
              <Feld titel="Konto">
                <select value={konto} aria-label="Konto" onChange={(e) => setKonto(e.target.value)}>
                  {konten.map((k) => <option key={k.kennung} value={k.kennung}>{k.name}</option>)}
                </select>
              </Feld>
            )}
          </>
        )}
        {!umbuchung && neuVorschlag && (
          <div className="zeile neu-vorschlag">
            <span className="neu-vorschlag-symbol"><Symbol name={neuVorschlag.symbol} groesse={22} /></span>
            <div className="wachsen">
              <div className="fett klein-titel">{`Neue Kategorie „${neuVorschlag.name}“?`}</div>
              <div className="klein zweit">Passt zur Bezeichnung, gibt es aber noch nicht.</div>
            </div>
            <button type="button" className="knopf-klein" onClick={() => vorschlagAblehnen(neuVorschlag)}>Nein</button>
            <button type="button" className="knopf-klein knopf-voll" onClick={() => vorschlagAnnehmen(neuVorschlag)}>Anlegen</button>
          </div>
        )}
        <Feld titel="Datum">
          <input
            type="date"
            value={isoTag(datum)}
            onChange={(e) => { const t = ausIsoTag(e.target.value); if (t !== null) setDatum(tagSetzen(datum, t)) }}
          />
        </Feld>
      </Sektion>

      {/* Wiederholen → Dauerauftrag */}
      {gehoertZuDauerauftrag ? (
        <Sektion fuss="Änderungen hier gelten nur für diese eine Buchung. Den Dauerauftrag selbst bearbeitest du im Tab „Planung“.">
          <Zeile><CalendarClock size={20} className="akzent" /> Gehört zu einem Dauerauftrag</Zeile>
        </Sektion>
      ) : (
        <Sektion
          fuss={wiederholung !== 'nie'
            ? `Es wird ein Dauerauftrag angelegt: ${beschreibung(plan)} Weitere Termine werden automatisch eingetragen – verwalten kannst du ihn im Tab „Planung“.`
            : undefined}
        >
          <Feld titel="Wiederholen">
            <select value={wiederholung} onChange={(e) => rhythmusWaehlen(e.target.value as RhythmusVorlage)}>
              {rhythmusVorlagen.map((v) => <option key={v.id} value={v.id}>{v.titel}</option>)}
            </select>
          </Feld>
          {wiederholung === 'eigener' && (
            <>
              <Zeile>
                <span className="wachsen">{`Alle ${intervall} ${einheitText[einheit][intervall === 1 ? 0 : 1]}`}</span>
                <Stepper wert={intervall} setzen={setIntervall} min={1} max={365} />
              </Zeile>
              <Zeile>
                <Segmente werte={EINHEITEN} wert={einheit} setzen={setEinheit} titel={(e) => einheitText[e][1]} />
              </Zeile>
            </>
          )}
          {wiederholung !== 'nie' && (
            <>
              <Feld titel="Endet">
                <select value={endeArt} onChange={(e) => setEndeArt(e.target.value as EndeArt)}>
                  {ENDE_ARTEN.map((e) => <option key={e} value={e}>{endeArtTitel[e]}</option>)}
                </select>
              </Feld>
              {endeArt === 'datum' && (
                <Feld titel="Enddatum">
                  <input
                    type="date"
                    min={isoTag(datum)}
                    value={isoTag(ende)}
                    onChange={(e) => { const t = ausIsoTag(e.target.value); if (t !== null) setEnde(Math.max(t, tagesAnfang(datum))) }}
                  />
                </Feld>
              )}
              {endeArt === 'anzahl' && (
                <Zeile>
                  <span className="wachsen">{`Nach ${anzahl} Termin${anzahl === 1 ? '' : 'en'}`}</span>
                  <Stepper wert={anzahl} setzen={setAnzahl} min={1} max={999} />
                </Zeile>
              )}
            </>
          )}
        </Sektion>
      )}

      <Sektion>
        <Zeile>
          <textarea className="eingabe" placeholder="Notiz (optional)" rows={2} value={notiz} onChange={(e) => setNotiz(e.target.value)} />
        </Zeile>
      </Sektion>

      {!umbuchung && <Sektion fuss="Merkt sich Typ, Betrag, Kategorie, Bezeichnung und Notiz – aber nicht das Datum.">
        <ZeilenKnopf onClick={alsVorlageSpeichern} deaktiviert={vorlageGespeichert}>
          {vorlageGespeichert
            ? <><CircleCheck size={18} /> Als Vorlage gespeichert</>
            : <><Copy size={18} /> Als Vorlage speichern</>}
        </ZeilenKnopf>
      </Sektion>}

      {buchung && (
        // Deutlich abgesetzt: rote Fläche über die volle Breite, Rückfrage vor dem Löschen
        <Sektion>
          <ZeilenKnopf art="rot-voll" onClick={() => setLoeschenFragen(true)}>
            <Trash size={18} /> Buchung löschen
          </ZeilenKnopf>
        </Sektion>
      )}

      {loeschenFragen && buchung && (
        <Dialog
          titel="Buchung löschen?"
          text={loeschenText}
          schliessen={() => setLoeschenFragen(false)}
          knoepfe={[{
            text: 'Löschen',
            destruktiv: true,
            ausfuehren: () => { void buchungenLoeschen([buchung.kennung]); schliessen() },
          }]}
        />
      )}
      <LadeAnzeige text={ladeText} />
    </Sheet>
  )
}

/** − / + wie `Stepper` */
function Stepper({ wert, setzen, min, max }: { wert: number; setzen: (n: number) => void; min: number; max: number }) {
  return (
    <span className="monat-stepper">
      <button type="button" aria-label="Weniger" disabled={wert <= min} onClick={() => setzen(Math.max(min, wert - 1))}><Minus size={16} /></button>
      <button type="button" aria-label="Mehr" disabled={wert >= max} onClick={() => setzen(Math.min(max, wert + 1))}><Plus size={16} /></button>
    </span>
  )
}

function WertpapierWahl({ papiere, wert, setzen, leer = 'Ohne Zuordnung' }: {
  papiere: { kennung: string; name: string }[]
  wert: string | null
  setzen: (w: string | null) => void
  leer?: string
}) {
  return (
    <Feld titel="Wertpapier">
      <select value={wert ?? ''} aria-label="Wertpapier" onChange={(e) => setzen(e.target.value || null)}>
        <option value="">{leer}</option>
        {papiere.map((w) => <option key={w.kennung} value={w.kennung}>{w.name}</option>)}
      </select>
    </Feld>
  )
}
