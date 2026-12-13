/** Vorlagen verwalten, Vorlage anlegen/bearbeiten und die Vorlagen-Leiste im Buchungsformular (Vorlagen.swift) */
import { useState } from 'react'
import { Copy, Pencil, Plus, Repeat, Trash } from 'lucide-react'
import { useDaten } from '../../daten/DatenKontext'
import { buchungsTypen, neueKennung, type BuchungsTyp, type Vorlage } from '../../daten/modelle'
import { betragBereinigen, betragFuerFeld } from '../../logik/betrag'
import { centAusText, euro } from '../../logik/geld'
import { listeFuer } from '../../logik/kategorien'
import { Segmente, ZeilenKnopf } from '../../komponenten/Felder'
import { findeKategorie, KategorieSymbol, Symbol } from '../../komponenten/KategorieSymbol'
import { Leer, Sektion, Zeile } from '../../komponenten/Liste'
import { Sheet } from '../../komponenten/Sheet'
import { KategorieAuswahl, standardKategorie } from './KategorieAuswahl'
import { Wischzeile } from './Wischzeile'
import { vorlagenSortiert } from '../../logik/monatHilfen'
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

export function VorlageZeile({ vorlage }: { vorlage: Vorlage }) {
  const { bestand } = useDaten()
  const kat = findeKategorie(bestand.kategorien, vorlage.kategorie, vorlage.typ)
  return (
    <div className="buchung-zeile">
      <KategorieSymbol kategorie={kat} />
      <div className="wachsen">
        <div className="buchung-titel">
          <span className="abschneiden">{vorlage.name}</span>
          {vorlage.wiederkehrend && <Repeat size={11} className="zweit" />}
        </div>
        <div className="klein zweit abschneiden">{`${vorlage.typ} · ${vorlage.kategorie}`}</div>
      </div>
      {vorlage.betrag !== null ? (
        <span className={`zahl buchung-betrag ${vorlage.typ === 'Einnahme' ? 'gruen' : 'rot'}`}>
          {(vorlage.typ === 'Einnahme' ? '+ ' : '− ') + euro(vorlage.betrag)}
        </span>
      ) : (
        <span className="klein zweit">Betrag offen</span>
      )}
    </div>
  )
}

// MARK: - Vorlage anlegen / bearbeiten

export function VorlageFormular(props: { offen: boolean; vorlage: Vorlage | null; schliessen: () => void }) {
  if (!props.offen) return null
  return <VorlageFormularInhalt vorlage={props.vorlage} schliessen={props.schliessen} />
}

function VorlageFormularInhalt({ vorlage, schliessen }: { vorlage: Vorlage | null; schliessen: () => void }) {
  const { bestand, vorlagenSichern, vorlagenLoeschen } = useDaten()
  const [name, setName] = useState(vorlage?.name ?? '')
  const [typ, setTyp] = useState<BuchungsTyp>(vorlage?.typ ?? 'Ausgabe')
  const [betragText, setBetragText] = useState(vorlage?.betrag != null ? betragFuerFeld(vorlage.betrag) : '')
  const [titel, setTitel] = useState(vorlage?.titel ?? '')
  const [kategorie, setKategorie] = useState(vorlage?.kategorie ?? standardKategorie(bestand.kategorien, vorlage?.typ ?? 'Ausgabe'))
  const [notiz, setNotiz] = useState(vorlage?.notiz ?? '')

  const betragLeer = betragText.trim() === ''
  const betrag = centAusText(betragText)
  const betragUngueltig = !betragLeer && betrag === null
  const nameLeer = name.trim() === ''

  const typSetzen = (neu: BuchungsTyp) => {
    setTyp(neu)
    const liste = listeFuer(bestand.kategorien, neu).map((k) => k.name)
    if (!liste.includes(kategorie)) setKategorie(standardKategorie(bestand.kategorien, neu))
  }

  const sichern = () => {
    if (nameLeer || betragUngueltig) return
    const felder = {
      name: name.trim(), titel: titel.trim(), betrag, typ, kategorie, notiz,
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
      aktion={{ text: 'Sichern', ausfuehren: sichern, deaktiviert: nameLeer || betragUngueltig }}
    >
      <Sektion fuss="Unter diesem Namen erscheint die Vorlage in der Auswahl.">
        <Zeile>
          <input className="eingabe" placeholder="Name der Vorlage, z. B. Tanken" value={name} autoFocus={!vorlage} onChange={(e) => setName(e.target.value)} />
        </Zeile>
      </Sektion>

      <Sektion
        fuss={betragUngueltig
          ? <span className="rot">Bitte einen gültigen Betrag eingeben, z. B. 12,50.</span>
          : 'Leer lassen, wenn der Betrag jedes Mal anders ist (z. B. Tanken). Die App fragt dann beim Eintragen danach.'}
      >
        <Zeile><Segmente werte={buchungsTypen} wert={typ} setzen={typSetzen} /></Zeile>
        <Zeile>
          <input
            className="eingabe zahl"
            inputMode="decimal"
            placeholder="Betrag (optional)"
            value={betragText}
            onChange={(e) => setBetragText(betragBereinigen(e.target.value))}
          />
          <span className="zweit">€</span>
        </Zeile>
      </Sektion>

      <Sektion>
        <Zeile>
          <input className="eingabe" placeholder="Bezeichnung, z. B. Aral" value={titel} onChange={(e) => setTitel(e.target.value)} />
        </Zeile>
        <KategorieAuswahl typ={typ} kategorie={kategorie} setzen={setKategorie} />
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

// MARK: - Leiste im Buchungsformular

/** Horizontale Leiste mit Vorlagen-Chips. Ein Tipp füllt das Formular aus. */
export function VorlagenLeiste({ vorlagen, gewaehlt, auswahl }: { vorlagen: Vorlage[]; gewaehlt: string | null; auswahl: (v: Vorlage) => void }) {
  const { bestand } = useDaten()
  return (
    <div className="vorlagen-leiste">
      {vorlagen.map((v) => {
        const kat = findeKategorie(bestand.kategorien, v.kategorie, v.typ)
        const farbe = kat?.farbe ?? '#8E8E93'
        const aktiv = v.kennung === gewaehlt
        return (
          <button
            key={v.kennung}
            type="button"
            className="vorlage-chip"
            style={{ color: farbe, background: `${farbe}${aktiv ? '59' : '1F'}`, borderColor: aktiv ? farbe : 'transparent' }}
            onClick={() => auswahl(v)}
          >
            <Symbol name={kat?.symbol ?? 'circle-help'} groesse={15} />
            {v.name}
          </button>
        )
      })}
    </div>
  )
}
