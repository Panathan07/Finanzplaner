import { useState } from 'react'
import { useDaten } from '../../daten/DatenKontext'
import { FALLBACK, type BuchungsTyp } from '../../daten/modelle'
import { kategorieAnlegen, listeFuer } from '../../logik/kategorien'
import { symbolFuer } from '../../logik/vorschlag'
import { Feld } from '../../komponenten/Felder'
import { findeKategorie, KategorieSymbol } from '../../komponenten/KategorieSymbol'
import { Sektion, Zeile } from '../../komponenten/Liste'
import { Sheet } from '../../komponenten/Sheet'
import './monat.css'

const NEU = '\u0001neue-kategorie'

/** Erste Kategorie des Typs (Standard beim Anlegen) */
export function standardKategorie(alle: Parameters<typeof listeFuer>[0], typ: BuchungsTyp): string {
  return listeFuer(alle, typ)[0]?.name ?? FALLBACK
}

/**
 * Auswahl der Kategorie in den Formularen – mit Eintrag „Neue Kategorie …“ (wie `KategoriePicker`).
 * Die neue Kategorie wird nach dem Sichern direkt ausgewählt.
 */
export function KategorieAuswahl({ typ, kategorie, setzen }: { typ: BuchungsTyp; kategorie: string; setzen: (k: string) => void }) {
  const { bestand } = useDaten()
  const [neuAnlegen, setNeuAnlegen] = useState(false)
  const optionen = listeFuer(bestand.kategorien, typ).map((k) => k.name)
  if (!optionen.includes(kategorie)) optionen.push(kategorie)
  const kat = findeKategorie(bestand.kategorien, kategorie, typ)

  return (
    <>
      <Feld titel="Kategorie">
        <KategorieSymbol kategorie={kat} groesse={26} />
        <select
          value={kategorie}
          aria-label="Kategorie"
          onChange={(e) => { if (e.target.value === NEU) setNeuAnlegen(true); else setzen(e.target.value) }}
        >
          {optionen.map((k) => <option key={k} value={k}>{k}</option>)}
          <option disabled>──────────</option>
          <option value={NEU}>Neue Kategorie …</option>
        </select>
      </Feld>
      {neuAnlegen && (
        <NeueKategorie typ={typ} schliessen={() => setNeuAnlegen(false)} angelegt={(name) => { setzen(name); setNeuAnlegen(false) }} />
      )}
    </>
  )
}

/** Kleines Formular für eine neue Kategorie (Symbol passend zum Namen, freie Farbe) */
function NeueKategorie({ typ, schliessen, angelegt }: { typ: BuchungsTyp; schliessen: () => void; angelegt: (name: string) => void }) {
  const { bestand, kategorienSetzen } = useDaten()
  const [name, setName] = useState('')
  const sauber = name.trim()
  const gibtEs = listeFuer(bestand.kategorien, typ).some((k) => k.name.toLowerCase() === sauber.toLowerCase())
  const symbol = symbolFuer(sauber)

  const sichern = () => {
    if (sauber === '' || gibtEs) return
    void kategorienSetzen(kategorieAnlegen(bestand.kategorien, sauber, symbol, typ))
    angelegt(sauber)
  }

  return (
    <Sheet titel="Neue Kategorie" offen schliessen={schliessen} aktion={{ text: 'Sichern', ausfuehren: sichern, deaktiviert: sauber === '' || gibtEs }}>
      <Sektion fuss={gibtEs ? <span className="rot">Diese Kategorie gibt es schon.</span> : `Neue Kategorie für ${typ === 'Einnahme' ? 'Einnahmen' : 'Ausgaben'}. Symbol und Farbe kannst du in den Einstellungen ändern.`}>
        <Zeile>
          <KategorieSymbol kategorie={{ symbol, farbe: '#007AFF' }} groesse={30} />
          <input
            className="eingabe"
            placeholder="Name"
            value={name}
            autoFocus
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') sichern() }}
          />
        </Zeile>
      </Sektion>
    </Sheet>
  )
}
