/** Vorlagen verwalten, Vorlage anlegen/bearbeiten und die Vorlagen-Leiste im Buchungsformular (Vorlagen.swift) */
import { useMemo, useState } from 'react'
import { Check, ChevronDown, ChevronUp, Copy, Pencil, Plus, Repeat, Trash } from 'lucide-react'
import { useDaten } from '../../daten/DatenKontext'
import {
  buchungsTypen, GIROKONTO, neueKennung, UMBUCHUNG, type Bestand, type BuchungsTyp, type Vorlage,
} from '../../daten/modelle'
import { betragBereinigen, betragFuerFeld } from '../../logik/betrag'
import { centAusText, euro } from '../../logik/geld'
import { artVon, kontoListe, kontoName } from '../../logik/konten'
import { listeFuer } from '../../logik/kategorien'
import { istUmbuchungsVorlage, vorlagenKonten, vorlagenSortiert } from '../../logik/monatHilfen'
import { KontoWahl, WertpapierWahl } from '../../komponenten/Eingaben'
import { Segmente, ZeilenKnopf } from '../../komponenten/Felder'
import { KategorieSymbol, symbolFuer } from '../../komponenten/KategorieSymbol'
import { Leer, Sektion, Zeile } from '../../komponenten/Liste'
import { Sheet } from '../../komponenten/Sheet'
import { KategorieAuswahl, standardKategorie } from './KategorieAuswahl'
import { Wischzeile } from './Wischzeile'
import './monat.css'

// MARK: - Vorlagen verwalten

export function VorlagenVerwaltung({ offen, schliessen }: { offen: boolean; schliessen: () => void }) {
  const { bestand, vorlagenLoeschen } = useDaten()
  const [bearbeiten, setBearbeiten] = useState<Vorlage | null>(null)
  const [neu, setNeu] = useState(false)
  const vorlagen = vorlagenSortiert(bestand.vorlagen)

  return (
    <>
      <Sheet titel="Vorlagen" offen={offen} schliessen={schliessen} aktion={{ text: 'Fertig', ausfuehren: schliessen }}>
        <Sektion>
          <ZeilenKnopf onClick={() => setNeu(true)}><Plus size={18} /> Neue Vorlage</ZeilenKnopf>
        </Sektion>
        {vorlagen.length === 0 ? (
          <Leer
            symbol={<Copy size={44} strokeWidth={1.6} />}
            titel="Noch keine Vorlagen"
            text="Lege Vorlagen für Buchungen an, die du oft einträgst – z. B. Miete, Tanken oder Mittagessen."
          />
        ) : (
          <Sektion fuss="Vorlagen findest du beim Anlegen einer neuen Buchung ganz oben und über das Symbol ⧉ oben in der Monatsansicht. Vorlagen mit Betrag werden dort mit einem Tipp eingetragen.">
            {vorlagen.map((v) => (
              <Wischzeile
                key={v.kennung}
                onClick={() => setBearbeiten(v)}
                loeschen={() => void vorlagenLoeschen([v.kennung])}
                menue={[
                  { text: 'Bearbeiten', symbol: <Pencil size={16} />, ausfuehren: () => setBearbeiten(v) },
                  { text: 'Löschen', symbol: <Trash size={16} />, destruktiv: true, ausfuehren: () => void vorlagenLoeschen([v.kennung]) },
                ]}
              >
                <VorlageZeile vorlage={v} />
              </Wischzeile>
            ))}
          </Sektion>
        )}
      </Sheet>
      <VorlageFormular offen={neu} vorlage={null} schliessen={() => setNeu(false)} />
      <VorlageFormular key={bearbeiten?.kennung} offen={bearbeiten !== null} vorlage={bearbeiten} schliessen={() => setBearbeiten(null)} />
    </>
  )
}

/** Zweite Zeile einer Vorlage: „Ausgabe · Lebensmittel“, „Girokonto → Tagesgeld“ oder mit Kontoname */
export function vorlageUnterzeile(v: Vorlage, b: Pick<Bestand, 'konten' | 'wertpapiere'>, kurz = false): string {
  const k = vorlagenKonten(v, b)
  const papier = k.wertpapier ? b.wertpapiere.find((w) => w.kennung === k.wertpapier)?.name : undefined
  // kurz (Kachel): vom Girokonto aus nur „→ Tagesgeld“
  const von = kurz && (v.konto ?? GIROKONTO) === GIROKONTO ? '' : `${kontoName(v.konto, b.konten)} `
  const teile = istUmbuchungsVorlage(v)
    ? [`${von}→ ${kontoName(v.gegenkonto, b.konten)}`]
    : [v.kategorie, ...(k.konto !== GIROKONTO ? [kontoName(k.konto, b.konten)] : [])]
  if (papier) teile.push(papier)
  return teile.join(' · ')
}

/** Betrag einer Vorlage mit Vorzeichen und Farbklasse; null = „Betrag offen“ */
function vorlageBetrag(v: Vorlage): { text: string; farbe: string } | null {
  if (v.betrag === null) return null
  if (istUmbuchungsVorlage(v)) return { text: euro(v.betrag), farbe: 'akzent' }
  return v.typ === 'Einnahme' ? { text: `+ ${euro(v.betrag)}`, farbe: 'gruen' } : { text: `− ${euro(v.betrag)}`, farbe: 'rot' }
}

export function VorlageZeile({ vorlage }: { vorlage: Vorlage }) {
  const { bestand } = useDaten()
  const betrag = vorlageBetrag(vorlage)
  return (
    <div className="buchung-zeile">
      <KategorieSymbol kategorie={symbolFuer(bestand.kategorien, vorlage)} />
      <div className="wachsen">
        <div className="buchung-titel">
          <span className="abschneiden">{vorlage.name}</span>
          {vorlage.wiederkehrend && <Repeat size={11} className="zweit" />}
        </div>
        <div className="klein zweit abschneiden">{vorlageUnterzeile(vorlage, bestand)}</div>
      </div>
      {betrag
        ? <span className={`zahl buchung-betrag ${betrag.farbe}`}>{betrag.text}</span>
        : <span className="klein zweit">Betrag offen</span>}
    </div>
  )
}

// MARK: - Vorlage anlegen / bearbeiten

export function VorlageFormular(props: { offen: boolean; vorlage: Vorlage | null; schliessen: () => void }) {
  if (!props.offen) return null
  return <VorlageFormularInhalt vorlage={props.vorlage} schliessen={props.schliessen} />
}

type Art = BuchungsTyp | 'Umbuchung'

function VorlageFormularInhalt({ vorlage, schliessen }: { vorlage: Vorlage | null; schliessen: () => void }) {
  const { bestand, vorlagenSichern, vorlagenLoeschen } = useDaten()
  const [name, setName] = useState(vorlage?.name ?? '')
  const [typ, setTyp] = useState<BuchungsTyp>(vorlage?.typ ?? 'Ausgabe')
  const [betragText, setBetragText] = useState(vorlage?.betrag != null ? betragFuerFeld(vorlage.betrag) : '')
  const [titel, setTitel] = useState(vorlage?.titel ?? '')
  const [kategorie, setKategorie] = useState(
    vorlage && !istUmbuchungsVorlage(vorlage) ? vorlage.kategorie : standardKategorie(bestand.kategorien, vorlage?.typ ?? 'Ausgabe'),
  )
  const [notiz, setNotiz] = useState(vorlage?.notiz ?? '')

  // Konten wie im Buchungsformular – nur, wenn es mehr als das Girokonto gibt
  const vk = vorlage ? vorlagenKonten(vorlage, bestand) : null
  const konten = useMemo(() => kontoListe(bestand.konten).filter((k) => !k.archiviert), [bestand.konten])
  const mehrereKonten = konten.length > 1
  const [umbuchung, setUmbuchung] = useState(vorlage ? istUmbuchungsVorlage(vorlage) : false)
  const [konto, setKonto] = useState(vk?.konto ?? GIROKONTO)
  const [gegenkonto, setGegenkonto] = useState(
    vk?.gegenkonto ?? konten.find((k) => k.art === 'tagesgeld')?.kennung ?? konten.find((k) => k.kennung !== GIROKONTO)?.kennung ?? GIROKONTO,
  )
  const [wertpapier, setWertpapier] = useState<string | null>(vk?.wertpapier ?? null)
  const art: Art = umbuchung ? 'Umbuchung' : typ
  const arten: Art[] = mehrereKonten || umbuchung ? [...buchungsTypen, 'Umbuchung'] : buchungsTypen
  const depot = !umbuchung ? null
    : artVon(gegenkonto, bestand.konten) === 'depot' ? gegenkonto
    : artVon(konto, bestand.konten) === 'depot' ? konto : null
  const dividende = !umbuchung && typ === 'Einnahme' && kategorie === 'Zinsen & Dividenden'
  const papiere = bestand.wertpapiere.filter((w) => (depot ? w.depot === depot : dividende) && !w.archiviert)
  const papier = papiere.some((w) => w.kennung === wertpapier) ? wertpapier : null

  const betragLeer = betragText.trim() === ''
  const betrag = centAusText(betragText)
  const betragUngueltig = !betragLeer && betrag === null
  const nameLeer = name.trim() === ''
  const kontenGleich = umbuchung && konto === gegenkonto
  const gesperrt = nameLeer || betragUngueltig || kontenGleich

  const typSetzen = (neu: BuchungsTyp) => {
    setTyp(neu)
    const liste = listeFuer(bestand.kategorien, neu).map((k) => k.name)
    if (!liste.includes(kategorie)) setKategorie(standardKategorie(bestand.kategorien, neu))
  }

  const sichern = () => {
    if (gesperrt) return
    const felder = {
      name: name.trim(), titel: titel.trim(), betrag, notiz,
      typ: umbuchung ? 'Ausgabe' as const : typ,
      kategorie: umbuchung ? UMBUCHUNG : kategorie,
      konto: konto === GIROKONTO ? null : konto,
      gegenkonto: umbuchung ? gegenkonto : null,
      wertpapier: papier,
    }
    void vorlagenSichern([
      vorlage
        ? { ...vorlage, ...felder }
        : { kennung: neueKennung(), wiederkehrend: false, nutzungen: 0, erstelltAm: Date.now(), ...felder },
    ])
    schliessen()
  }

  return (
    <Sheet
      titel={vorlage ? 'Vorlage bearbeiten' : 'Neue Vorlage'}
      offen
      schliessen={schliessen}
      aktion={{ text: 'Sichern', ausfuehren: sichern, deaktiviert: gesperrt }}
    >
      <Sektion fuss="Unter diesem Namen erscheint die Vorlage in der Auswahl.">
        <Zeile>
          <input className="eingabe" placeholder="Name der Vorlage, z. B. Tanken" aria-label="Name der Vorlage" value={name} autoFocus={!vorlage} onChange={(e) => setName(e.target.value)} />
        </Zeile>
      </Sektion>

      <Sektion
        fuss={betragUngueltig
          ? <span className="rot">Bitte einen gültigen Betrag eingeben, z. B. 12,50.</span>
          : 'Leer lassen, wenn der Betrag jedes Mal anders ist (z. B. Tanken). Die App fragt dann beim Eintragen danach.'}
      >
        <Zeile>
          <Segmente
            werte={arten}
            wert={art}
            setzen={(a) => { if (a === 'Umbuchung') setUmbuchung(true); else { setUmbuchung(false); typSetzen(a) } }}
          />
        </Zeile>
        <Zeile>
          <input
            className="eingabe zahl"
            inputMode="decimal"
            placeholder="Betrag (optional)"
            aria-label="Betrag"
            value={betragText}
            onChange={(e) => setBetragText(betragBereinigen(e.target.value))}
          />
          <span className="zweit">€</span>
        </Zeile>
      </Sektion>

      <Sektion fuss={kontenGleich ? <span className="rot">Bitte zwei verschiedene Konten wählen.</span> : undefined}>
        <Zeile>
          <input className="eingabe" placeholder={umbuchung ? 'Bezeichnung, z. B. Sparrate' : 'Bezeichnung, z. B. Aral'} aria-label="Bezeichnung" value={titel} onChange={(e) => setTitel(e.target.value)} />
        </Zeile>
        {umbuchung ? (
          <>
            <KontoWahl titel="Von" label="Von Konto" wert={konto} setzen={setKonto} konten={konten} />
            <KontoWahl titel="Nach" label="Nach Konto" wert={gegenkonto} setzen={setGegenkonto} konten={konten} />
          </>
        ) : (
          <>
            <KategorieAuswahl typ={typ} kategorie={kategorie} setzen={setKategorie} />
            {mehrereKonten && <KontoWahl titel="Konto" label="Konto" wert={konto} setzen={setKonto} konten={konten} />}
          </>
        )}
        {papiere.length > 0 && <WertpapierWahl papiere={papiere} wert={papier} setzen={setWertpapier} leer={dividende ? 'Keins' : undefined} />}
      </Sektion>

      <Sektion>
        <Zeile>
          <textarea className="eingabe" placeholder="Notiz (optional)" rows={2} value={notiz} onChange={(e) => setNotiz(e.target.value)} />
        </Zeile>
      </Sektion>

      {vorlage && (
        <Sektion>
          <ZeilenKnopf art="rot" onClick={() => { void vorlagenLoeschen([vorlage.kennung]); schliessen() }}>Vorlage löschen</ZeilenKnopf>
        </Sektion>
      )}
    </Sheet>
  )
}

// MARK: - Auswahl im Buchungsformular

/** So viele Vorlagen zeigt die Auswahl zugeklappt (die meistgenutzten) */
export const VORLAGEN_ZUGEKLAPPT = 4

/**
 * Vorlagen als Kacheln: Symbol, Name, darunter Betrag (oder „Betrag offen“) und Kategorie bzw. „Von → Nach“.
 * Zugeklappt nur die meistgenutzten; die gewählte Vorlage ist immer zu sehen. Ein Tipp füllt das Formular aus.
 */
export function VorlagenAuswahl({ vorlagen, gewaehlt, auswahl }: { vorlagen: Vorlage[]; gewaehlt: string | null; auswahl: (v: Vorlage) => void }) {
  const { bestand } = useDaten()
  const [alle, setAlle] = useState(false)
  const mehr = vorlagen.length > VORLAGEN_ZUGEKLAPPT
  const sichtbar = alle || !mehr ? vorlagen : (() => {
    const oben = vorlagen.slice(0, VORLAGEN_ZUGEKLAPPT)
    const g = vorlagen.find((v) => v.kennung === gewaehlt)
    return g && !oben.includes(g) ? [...oben.slice(0, -1), g] : oben
  })()
  return (
    <div className="vorlagen-auswahl">
      <div className="vorlagen-kacheln">
        {sichtbar.map((v) => {
          const sym = symbolFuer(bestand.kategorien, v)
          const farbe = sym?.farbe ?? '#8E8E93'
          const aktiv = v.kennung === gewaehlt
          const betrag = vorlageBetrag(v)
          return (
            <button
              key={v.kennung}
              type="button"
              className={`vorlage-kachel${aktiv ? ' aktiv' : ''}`}
              style={aktiv ? { borderColor: farbe, background: `${farbe}1F` } : undefined}
              aria-pressed={aktiv}
              onClick={() => auswahl(v)}
            >
              <span className="vorlage-kachel-symbol">
                <KategorieSymbol kategorie={sym} groesse={28} />
                {aktiv && <span className="vorlage-kachel-haken" style={{ background: farbe }} aria-hidden><Check size={11} strokeWidth={3.5} /></span>}
              </span>
              <span className="vorlage-kachel-text">
                <span className="vorlage-kachel-name">{v.name}</span>
                {betrag
                  ? <span className={`zahl vorlage-kachel-betrag ${betrag.farbe}`}>{betrag.text}</span>
                  : <span className="vorlage-kachel-betrag zweit">Betrag offen</span>}
                <span className="klein zweit abschneiden">{vorlageUnterzeile(v, bestand, true)}</span>
              </span>
            </button>
          )
        })}
      </div>
      {mehr && (
        <button type="button" className="vorlagen-mehr akzent" onClick={() => setAlle(!alle)} aria-expanded={alle}>
          {alle
            ? <><ChevronUp size={16} /> Weniger anzeigen</>
            : <><ChevronDown size={16} /> Alle {vorlagen.length} Vorlagen</>}
        </button>
      )}
    </div>
  )
}
