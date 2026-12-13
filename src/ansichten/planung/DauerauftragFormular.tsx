/**
 * Dauerauftrag anlegen / bearbeiten – Port von `DauerauftragFormView` (PlanungView.swift).
 * Wird auch vom Monat-Tab benutzt. `auftrag = null` → neuer Dauerauftrag.
 */
import { useState } from 'react'
import { useDaten } from '../../daten/DatenKontext'
import { buchungsTypen, FALLBACK, GIROKONTO, istUmbuchung, kontoVon, neueKennung, UMBUCHUNG, type BuchungsTyp, type Dauerauftrag, type Einheit, type EndeArt } from '../../daten/modelle'
import { wertpapiereVon } from '../../logik/depot'
import { artVon, kontoListe } from '../../logik/konten'
import { betragBereinigen, betragFuerFeld } from '../../logik/betrag'
import { ausIsoTag, isoTag, plusJahre, tagesAnfang } from '../../logik/datum'
import { centAusText } from '../../logik/geld'
import { listeFuer } from '../../logik/kategorien'
import {
  aufBuchungenAnwenden, beschreibung, einheitText, endeArtTitel, faelligeBuchungen, fortsetzen, naechste, passendeVorlage,
  rhythmusVorlagen, termine, type RhythmusVorlage, type Terminplan,
} from '../../logik/planer'
import { Sheet } from '../../komponenten/Sheet'
import { Dialog } from '../../komponenten/Dialog'
import { Feld, Schalter, Segmente, ZeilenKnopf } from '../../komponenten/Felder'
import { Sektion } from '../../komponenten/Liste'
import { KategorieSymbol, findeKategorie } from '../../komponenten/KategorieSymbol'
import { LadeAnzeige, zeichnenLassen } from '../../komponenten/LadeAnzeige'
import { Stepper } from './Bausteine'
import './planung.css'

export interface DauerauftragFormularProps {
  auftrag: Dauerauftrag | null
  offen: boolean
  schliessen: () => void
  /** Vorbelegung für einen neuen Auftrag, z. B. Sparplan aus dem Depot */
  vorlage?: AuftragVorlage
}

export type AuftragVorlage = Partial<Pick<Dauerauftrag, 'titel' | 'konto' | 'gegenkonto' | 'wertpapier'>>

export function DauerauftragFormular({ auftrag, offen, schliessen, vorlage }: DauerauftragFormularProps) {
  if (!offen) return null
  // Neu aufbauen, sobald es um einen anderen Auftrag geht – so startet der Zustand immer frisch
  return <Formular key={auftrag?.kennung ?? 'neu'} auftrag={auftrag} schliessen={schliessen} vorlage={auftrag ? undefined : vorlage} />
}

const EINHEITEN: Einheit[] = ['tage', 'wochen', 'monate', 'jahre']
const ENDE_ARTEN: EndeArt[] = ['nie', 'datum', 'anzahl']

const langesDatum = (t: number) =>
  new Date(t).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

function Formular({ auftrag, schliessen, vorlage: fuellung }: { auftrag: Dauerauftrag | null; schliessen: () => void; vorlage?: AuftragVorlage }) {
  const { bestand, auftraegeSichern, auftraegeLoeschen, buchungenSichern, buchungenLoeschen } = useDaten()
  const kategorien = bestand.kategorien

  const [typ, setTyp] = useState<BuchungsTyp>(auftrag?.typ ?? 'Ausgabe')
  const [betragText, setBetragText] = useState(auftrag ? betragFuerFeld(auftrag.betrag) : '')
  const [titel, setTitel] = useState(auftrag?.titel ?? fuellung?.titel ?? '')
  const [kategorie, setKategorie] = useState(
    () => auftrag?.kategorie ?? listeFuer(kategorien, 'Ausgabe')[0]?.name ?? FALLBACK,
  )
  const [notiz, setNotiz] = useState(auftrag?.notiz ?? '')
  // Konten: Sparrate als Umbuchung (z. B. Giro → Tagesgeld) oder Konto des Auftrags
  const konten = kontoListe(bestand.konten).filter((k) => !k.archiviert || k.kennung === auftrag?.konto || k.kennung === auftrag?.gegenkonto)
  const mehrereKonten = konten.length > 1
  const [umbuchung, setUmbuchung] = useState(auftrag ? istUmbuchung(auftrag) : !!fuellung?.gegenkonto)
  const [konto, setKonto] = useState(auftrag ? kontoVon(auftrag) : fuellung?.konto ?? GIROKONTO)
  const [gegenkonto, setGegenkonto] = useState(
    auftrag?.gegenkonto ?? fuellung?.gegenkonto ?? konten.find((k) => k.art === 'tagesgeld')?.kennung ?? konten.find((k) => k.kennung !== GIROKONTO)?.kennung ?? GIROKONTO,
  )
  type Art = BuchungsTyp | 'Umbuchung'
  const arten: Art[] = mehrereKonten || umbuchung ? [...buchungsTypen, 'Umbuchung'] : buchungsTypen
  const umbuchungUngueltig = umbuchung && konto === gegenkonto
  // Sparplan: Umbuchung auf (oder von) einem Depot – optional mit Wertpapier
  const [wertpapier, setWertpapier] = useState<string | null>(auftrag?.wertpapier ?? fuellung?.wertpapier ?? null)
  const depot = !umbuchung ? null
    : artVon(gegenkonto, bestand.konten) === 'depot' ? gegenkonto
    : artVon(konto, bestand.konten) === 'depot' ? konto : null
  const papiere = depot ? wertpapiereVon(depot, bestand).filter((w) => !w.archiviert || w.kennung === wertpapier) : []
  const papier = papiere.some((w) => w.kennung === wertpapier) ? wertpapier : null
  const kontoFelder = {
    typ: umbuchung ? 'Ausgabe' as const : typ,
    kategorie: umbuchung ? UMBUCHUNG : kategorie,
    konto: konto === GIROKONTO ? null : konto,
    gegenkonto: umbuchung ? gegenkonto : null,
    wertpapier: papier,
  }

  const [vorlage, setVorlage] = useState<RhythmusVorlage>(
    auftrag ? passendeVorlage(auftrag.intervall, auftrag.einheit) : 'monatlich',
  )
  const [intervall, setIntervall] = useState(auftrag?.intervall ?? 1)
  const [einheit, setEinheit] = useState<Einheit>(auftrag?.einheit ?? 'monate')
  const [start, setStart] = useState(() => auftrag?.start ?? tagesAnfang(Date.now()))
  const [endeArt, setEndeArt] = useState<EndeArt>(auftrag?.endeArt ?? 'nie')
  const [ende, setEnde] = useState(() => auftrag?.ende ?? plusJahre(auftrag?.start ?? tagesAnfang(Date.now()), 1))
  const [anzahl, setAnzahl] = useState(auftrag?.anzahl ?? 12)

  const [pausiert, setPausiert] = useState(auftrag?.pausiert ?? false)
  const [nachbuchen, setNachbuchen] = useState(true)
  const [aufBisherige, setAufBisherige] = useState(false)
  const [loeschenFragen, setLoeschenFragen] = useState(false)
  const [ladeText, setLadeText] = useState<string | null>(null)

  const betrag = centAusText(betragText)
  const plan: Terminplan = { start: tagesAnfang(start), intervall, einheit, endeArt, ende, anzahl }
  const gestern = tagesAnfang(Date.now()) - 1000

  /** Termine vor heute (nur beim Anlegen relevant) */
  const vergangene = auftrag === null ? termine(plan, null, gestern).length : 0
  /** Beim Bearbeiten: eingetragene Buchungen, die die geänderten Angaben übernehmen würden */
  const bisherige = auftrag && betrag !== null
    ? aufBuchungenAnwenden(auftrag, { titel: titel.trim(), betrag, notiz, ...kontoFelder }, bestand.buchungen)
    : []
  /** Die nächsten Termine ab heute */
  const naechsteTermine = naechste(plan, 5, gestern)

  // Kategorien des Typs – plus die aktuelle, falls es sie nicht mehr gibt
  const optionen = listeFuer(kategorien, typ).map((k) => k.name)
  if (!optionen.includes(kategorie)) optionen.push(kategorie)

  function typSetzen(neu: BuchungsTyp) {
    setTyp(neu)
    const liste = listeFuer(kategorien, neu).map((k) => k.name)
    if (!liste.includes(kategorie)) setKategorie(liste[0] ?? FALLBACK)
  }

  function vorlageSetzen(neu: RhythmusVorlage) {
    setVorlage(neu)
    const w = rhythmusVorlagen.find((v) => v.id === neu)?.werte
    if (w) { setIntervall(w[0]); setEinheit(w[1]) }
  }

  async function speichern() {
    if (betrag === null || ladeText || umbuchungUngueltig) return
    setLadeText('Wird gespeichert …')
    await zeichnenLassen()
    const sauberTitel = titel.trim()
    const felder = {
      titel: sauberTitel, betrag, notiz, ...kontoFelder,
      start: tagesAnfang(start), intervall, einheit, endeArt, ende, anzahl,
    }

    let neu: Dauerauftrag
    if (auftrag) {
      neu = { ...auftrag, ...felder }
      neu = auftrag.pausiert && !pausiert ? fortsetzen(neu) : { ...neu, pausiert }
    } else {
      neu = {
        kennung: neueKennung(), ...felder, pausiert: false, gebuchtBis: null, erstelltAm: Date.now(),
      }
      // Termine vor heute als „erledigt“ markieren
      if (!nachbuchen) neu.gebuchtBis = termine(neu, null, gestern).at(-1) ?? null
    }

    // Fällige Termine sofort eintragen (wie Planer.ausfuehren)
    const faellig = faelligeBuchungen([neu], Date.now(), bestand.bewertungen ?? [])
    await auftraegeSichern([faellig.auftraege[0] ?? neu])
    // Auf Wunsch die Korrektur auch auf schon eingetragene Buchungen übertragen
    const korrigiert = auftrag && aufBisherige ? aufBuchungenAnwenden(auftrag, neu, bestand.buchungen) : []
    const zuSichern = [...korrigiert, ...faellig.buchungen]
    if (zuSichern.length > 0) await buchungenSichern(zuSichern)
    setLadeText(null)
    schliessen()
  }

  async function loeschen(mitBuchungen: boolean) {
    if (!auftrag) return
    setLadeText('Wird gelöscht …')
    await zeichnenLassen()
    if (mitBuchungen) {
      const kennung = auftrag.kennung.toUpperCase()
      const weg = bestand.buchungen.filter((b) => b.dauerauftragID?.toUpperCase() === kennung).map((b) => b.kennung)
      if (weg.length > 0) await buchungenLoeschen(weg)
    }
    await auftraegeLoeschen([auftrag.kennung])
    setLadeText(null)
    schliessen()
  }

  const kat = findeKategorie(kategorien, kategorie, typ)

  return (
    <Sheet
      titel={auftrag === null ? 'Neuer Dauerauftrag' : 'Dauerauftrag'}
      offen
      // Escape bei offener Rückfrage schließt nur die Rückfrage
      schliessen={() => (loeschenFragen ? setLoeschenFragen(false) : schliessen())}
      aktion={{ text: 'Sichern', ausfuehren: () => void speichern(), deaktiviert: betrag === null || umbuchungUngueltig }}
    >
      <Sektion>
        <div className="zeile">
          <Segmente
            werte={arten}
            wert={umbuchung ? 'Umbuchung' : typ}
            setzen={(a: Art) => { if (a === 'Umbuchung') setUmbuchung(true); else { setUmbuchung(false); typSetzen(a) } }}
          />
        </div>
        <label className="zeile betrag-gross">
          <input
            className="dauer-betrag-eingabe zahl"
            inputMode="decimal"
            autoComplete="off"
            aria-label="Betrag"
            placeholder="0,00"
            value={betragText}
            style={{ width: `${Math.max(betragText.length, 4) + 0.5}ch` }}
            onChange={(e) => setBetragText(betragBereinigen(e.target.value))}
          />
          <span className="dauer-betrag-euro">€</span>
        </label>
      </Sektion>

      <Sektion>
        <div className="zeile">
          <input
            className="eingabe"
            aria-label="Bezeichnung"
            placeholder={umbuchung ? (depot ? 'z. B. Sparplan ETF' : 'z. B. Sparrate') : 'z. B. Miete, Netflix, Gehalt'}
            value={titel}
            onChange={(e) => setTitel(e.target.value)}
          />
        </div>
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
            {papiere.length > 0 && (
              <Feld titel="Wertpapier">
                <select value={papier ?? ''} aria-label="Wertpapier" onChange={(e) => setWertpapier(e.target.value || null)}>
                  <option value="">Ohne Zuordnung</option>
                  {papiere.map((w) => <option key={w.kennung} value={w.kennung}>{w.name}</option>)}
                </select>
              </Feld>
            )}
            {umbuchungUngueltig && <div className="zeile klein rot">Bitte zwei verschiedene Konten wählen.</div>}
          </>
        ) : (
          <>
            <Feld titel="Kategorie">
              <KategorieSymbol kategorie={kat} groesse={26} />
              <select value={kategorie} onChange={(e) => setKategorie(e.target.value)}>
                {optionen.map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </Feld>
            {mehrereKonten && (
              <Feld titel="Konto">
                <select value={konto} aria-label="Konto" onChange={(e) => setKonto(e.target.value)}>
                  {konten.map((k) => <option key={k.kennung} value={k.kennung}>{k.name}</option>)}
                </select>
              </Feld>
            )}
          </>
        )}
        <div className="zeile">
          <textarea
            className="eingabe"
            aria-label="Notiz"
            placeholder="Notiz (optional)"
            rows={2}
            value={notiz}
            onChange={(e) => setNotiz(e.target.value)}
          />
        </div>
      </Sektion>

      <Sektion titel="Rhythmus">
        <Feld titel="Wiederholen">
          <select value={vorlage} onChange={(e) => vorlageSetzen(e.target.value as RhythmusVorlage)}>
            {rhythmusVorlagen.filter((v) => v.id !== 'nie').map((v) => (
              <option key={v.id} value={v.id}>{v.titel}</option>
            ))}
          </select>
        </Feld>
        {vorlage === 'eigener' && (
          <div className="einblenden-rutsch">
            <Stepper wert={intervall} setzen={setIntervall} min={1} max={365}>
              Alle {intervall} {einheitText[einheit][intervall === 1 ? 0 : 1]}
            </Stepper>
            <div className="zeile">
              <Segmente werte={EINHEITEN} wert={einheit} setzen={setEinheit} titel={(e) => einheitText[e][1]} />
            </div>
          </div>
        )}
      </Sektion>

      <Sektion titel="Zeitraum" fuss={beschreibung(plan)}>
        <Feld titel="Erster Termin">
          <input
            type="date"
            value={isoTag(start)}
            onChange={(e) => { const t = ausIsoTag(e.target.value); if (t !== null) setStart(t) }}
          />
        </Feld>
        <Feld titel="Endet">
          <select value={endeArt} onChange={(e) => setEndeArt(e.target.value as EndeArt)}>
            {ENDE_ARTEN.map((a) => <option key={a} value={a}>{endeArtTitel[a]}</option>)}
          </select>
        </Feld>
        {endeArt === 'datum' && (
          <div className="einblenden-rutsch">
            <Feld titel="Enddatum">
              <input
                type="date"
                min={isoTag(start)}
                value={isoTag(Math.max(ende, tagesAnfang(start)))}
                onChange={(e) => { const t = ausIsoTag(e.target.value); if (t !== null) setEnde(Math.max(t, tagesAnfang(start))) }}
              />
            </Feld>
          </div>
        )}
        {endeArt === 'anzahl' && (
          <div className="einblenden-rutsch">
            <Stepper wert={anzahl} setzen={setAnzahl} min={1} max={999}>
              Nach {anzahl} Termin{anzahl === 1 ? '' : 'en'}
            </Stepper>
          </div>
        )}
      </Sektion>

      {auftrag === null && vergangene > 0 && (
        <Sektion
          fuss={nachbuchen
            ? `${vergangene} Termin${vergangene === 1 ? '' : 'e'} vor heute ${vergangene === 1 ? 'wird' : 'werden'} sofort als Buchung eingetragen.`
            : 'Termine vor heute werden übersprungen.'}
        >
          <Schalter titel="Vergangene Termine eintragen" an={nachbuchen} setzen={setNachbuchen} />
        </Sektion>
      )}

      {auftrag !== null && bisherige.length > 0 && (
        <Sektion
          fuss={aufBisherige
            ? `${bisherige.length} bereits eingetragene Buchung${bisherige.length === 1 ? '' : 'en'} ${bisherige.length === 1 ? 'wird' : 'werden'} mit geändert – etwa um einen Fehler zu korrigieren. Einzeln geänderte Werte (z. B. der echte Betrag aus dem Kontoauszug) bleiben erhalten.`
            : 'Die Änderung gilt nur für künftige Termine. Bereits eingetragene Buchungen bleiben, wie sie sind.'}
        >
          <Schalter titel="Auch bisherige Buchungen ändern" an={aufBisherige} setzen={setAufBisherige} />
        </Sektion>
      )}

      {auftrag !== null && (
        <Sektion fuss="Während der Pause wird nichts eingetragen. Verpasste Termine werden beim Fortsetzen übersprungen.">
          <Schalter titel="Pausiert" an={pausiert} setzen={setPausiert} />
        </Sektion>
      )}

      <Sektion titel="Nächste Termine">
        {naechsteTermine.length === 0 ? (
          <div className="zeile zweit">Keine weiteren Termine.</div>
        ) : (
          naechsteTermine.map((d) => <div key={d} className="zeile">{langesDatum(d)}</div>)
        )}
      </Sektion>

      {auftrag !== null && (
        <Sektion>
          <ZeilenKnopf art="rot-voll" onClick={() => setLoeschenFragen(true)}>Dauerauftrag löschen</ZeilenKnopf>
        </Sektion>
      )}

      {loeschenFragen && (
        <Dialog
          titel="Dauerauftrag löschen?"
          text="Bereits eingetragene Buchungen bleiben erhalten, wenn du nur den Dauerauftrag löschst."
          schliessen={() => setLoeschenFragen(false)}
          knoepfe={[
            { text: 'Nur den Dauerauftrag löschen', destruktiv: true, ausfuehren: () => void loeschen(false) },
            { text: 'Auch alle eingetragenen Buchungen löschen', destruktiv: true, ausfuehren: () => void loeschen(true) },
          ]}
        />
      )}

      <LadeAnzeige text={ladeText} />
    </Sheet>
  )
}
