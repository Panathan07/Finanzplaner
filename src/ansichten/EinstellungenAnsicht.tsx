/**
 * Einstellungen-Tab – entspricht EinstellungenView.swift:
 * Darstellung (System/Hell/Dunkel), Kategorien für Ausgaben und Einnahmen (bearbeiten, anlegen,
 * umsortieren), auf Standard zurücksetzen, abgelehnte Kategorie-Vorschläge wieder zeigen.
 */
import { useMemo, useState } from 'react'
import { useAktionen, useTeile, useWert } from '../daten/DatenKontext'
import type { BuchungsTyp, Kategorie } from '../daten/modelle'
import { listeFuer, standardKategorien, verschieben } from '../logik/kategorien'
import { ABGELEHNT_SCHLUESSEL } from '../logik/vorschlag'
import { Kopf, Sektion, Zeile } from '../komponenten/Liste'
import { Segmente, ZeilenKnopf } from '../komponenten/Felder'
import { Dialog } from '../komponenten/Dialog'
import { KategorieListe } from './einstellungen/KategorieListe'
import { KategorieForm } from './einstellungen/KategorieForm'
import { anzahlProKategorie, verschiebenNach } from '../anwendung/kategorien'
import './einstellungen/einstellungen.css'

type Darstellung = 'system' | 'hell' | 'dunkel'
const DARSTELLUNGEN: readonly Darstellung[] = ['system', 'hell', 'dunkel']
const DARSTELLUNG_TITEL: Record<Darstellung, string> = { system: 'System', hell: 'Hell', dunkel: 'Dunkel' }

/** Offenes Formular: bestehende Kategorie oder neue für einen Typ */
type Formular = { kategorie: Kategorie; typ: BuchungsTyp } | { kategorie: null; typ: BuchungsTyp }

export function EinstellungenAnsicht() {
  const bestand = useTeile('kategorien', 'buchungen')
  const { kategorienSetzen } = useAktionen()
  const [darstellung, setDarstellung] = useWert<Darstellung>('darstellung', 'system')
  const [abgelehnt, setAbgelehnt] = useWert(ABGELEHNT_SCHLUESSEL, [] as string[])

  const [bearbeiten, setBearbeiten] = useState(false)
  const [formular, setFormular] = useState<Formular | null>(null)
  const [zuruecksetzenFragen, setZuruecksetzenFragen] = useState(false)

  const alle = bestand.kategorien
  // Anzahl Buchungen pro Kategorie (Schlüssel: Typ|Name)
  const anzahl = useMemo(() => anzahlProKategorie(bestand.buchungen), [bestand.buchungen])
  const anzahlVon = (k: Kategorie) => anzahl.get(`${k.typ}|${k.name}`) ?? 0

  const sichern = (liste: Kategorie[]) => {
    if (liste !== alle) void kategorienSetzen(liste)
  }

  const abgelehnteAnzahl = abgelehnt.length

  const abschnitt = (typ: BuchungsTyp, titel: string) => (
    <KategorieListe
      titel={titel}
      kategorien={listeFuer(alle, typ)}
      anzahl={anzahlVon}
      bearbeiten={bearbeiten}
      oeffnen={(k) => setFormular({ kategorie: k, typ: k.typ })}
      neu={() => setFormular({ kategorie: null, typ })}
      verschieben={(id, schritt) => sichern(verschieben(alle, id, schritt))}
      ziehen={(id, ziel) => sichern(verschiebenNach(alle, id, ziel))}
    />
  )

  return (
    <>
      <Kopf
        titel="Einstellungen"
        rechts={
          <button type="button" className={`link einst-bearbeiten${bearbeiten ? ' fett' : ''}`} onClick={() => setBearbeiten(!bearbeiten)}>
            {bearbeiten ? 'Fertig' : 'Kategorien bearbeiten'}
          </button>
        }
      />

      <Sektion titel="Darstellung" fuss="„System“ übernimmt automatisch die Einstellung deines Geräts.">
        <div className="zeile">
          <Segmente werte={DARSTELLUNGEN} wert={darstellung} setzen={setDarstellung} titel={(d) => DARSTELLUNG_TITEL[d]} />
        </div>
      </Sektion>

      {abschnitt('Ausgabe', 'Kategorien für Ausgaben')}
      {abschnitt('Einnahme', 'Kategorien für Einnahmen')}

      <Sektion fuss="Tippe eine Kategorie an, um Name, Farbe und Symbol zu ändern. Reihenfolge ändern: oben auf „Kategorien bearbeiten“ tippen und die Kategorien an den Griffen ≡ ziehen oder mit den Pfeilen verschieben.">
        <ZeilenKnopf art="rot" onClick={() => setZuruecksetzenFragen(true)}>Kategorien auf Standard zurücksetzen</ZeilenKnopf>
      </Sektion>

      <Sektion
        titel="Kategorie-Vorschläge"
        fuss={abgelehnteAnzahl === 0
          ? 'Beim Eintragen einer Buchung wählt die App anhand der Bezeichnung eine passende Kategorie. Passt nur eine neue, schlägt sie vor, sie anzulegen.'
          : `${abgelehnteAnzahl} vorgeschlagene neue Kategorie(n) hast du mit „Nein“ abgelehnt – sie werden nicht mehr vorgeschlagen.`}
      >
        <Zeile>
          <button type="button" className="link einst-ganz" disabled={abgelehnteAnzahl === 0} onClick={() => setAbgelehnt([])}>
            Abgelehnte Vorschläge wieder zeigen
          </button>
        </Zeile>
      </Sektion>

      <p className="einst-stand">Version vom {__STAND__}</p>

      {formular && (
        <KategorieForm
          key={formular.kategorie?.id ?? `neu-${formular.typ}`}
          kategorie={formular.kategorie}
          typ={formular.typ}
          schliessen={() => setFormular(null)}
        />
      )}

      {zuruecksetzenFragen && (
        <Dialog
          titel="Kategorien zurücksetzen?"
          text="Alle Kategorien bekommen wieder die ursprünglichen Namen, Farben und Symbole. Deine Buchungen bleiben erhalten und behalten ihren Kategorie-Namen."
          knoepfe={[{ text: 'Zurücksetzen', destruktiv: true, ausfuehren: () => void kategorienSetzen(standardKategorien()) }]}
          schliessen={() => setZuruecksetzenFragen(false)}
        />
      )}
    </>
  )
}
