import { useMemo, useState } from 'react'
import { CircleCheck, FileDown } from 'lucide-react'
import { Kopf, Sektion, Zeile } from '../../komponenten/Liste'
import { Segmente } from '../../komponenten/Felder'
import { Symbol } from '../../komponenten/KategorieSymbol'
import { useDaten } from '../../daten/DatenKontext'
import type { BuchungsTyp } from '../../daten/modelle'
import { listeFuer } from '../../logik/kategorien'
import {
  beispielCSV, beispielZeilen, pflichtSpalten, rechtsbuendigeSpalten, spaltenInfos, spaltenNamen,
  vorlageInhalt, vorlageName, type ImportArt,
} from '../../logik/csv'
import { weitergeben } from './teilen'

const arten: ImportArt[] = ['buchungen', 'auftraege', 'kategorien']
const artTitel: Record<ImportArt, string> = { buchungen: 'Buchungen', auftraege: 'Daueraufträge', kategorien: 'Kategorien' }

function checkliste(art: ImportArt): string[] {
  const gemeinsam = ['Als CSV gespeichert, nicht als .xlsx (Excel: „CSV UTF-8“, LibreOffice: „Text CSV“)',
    'Erste Zeile enthält die Spaltennamen']
  switch (art) {
    case 'buchungen':
      return [...gemeinsam, 'Monat, Tag und Betrag in jeder Zeile ausgefüllt',
        'Tag passt zum Monat (z. B. kein 30. Februar)',
        'Beträge ohne Minus, wenn die Spalte „Typ“ ausgefüllt ist']
    case 'auftraege':
      return [...gemeinsam, 'Betrag, Rhythmus und Erster Termin in jeder Zeile ausgefüllt',
        'Rhythmus in Worten, z. B. „Monatlich“ oder „Alle 2 Wochen“',
        'Eigene Kopfzeile mit den Dauerauftrags-Spalten – daran erkennt „Importieren“ die Tabelle']
    case 'kategorien':
      return [...gemeinsam, 'Typ und Name in jeder Zeile ausgefüllt',
        'Farben als Hex-Code mit 6 Stellen, z. B. #34C759',
        'Auf einem neuen Gerät: Kategorien zuerst importieren, dann Buchungen und Daueraufträge']
  }
}

/** Zeigt, wie eine Tabelle für den Import aussehen muss – mit Beispiel, Spaltenerklärung und Vorlage. */
export function BeispielAnsicht({ zurueck }: { zurueck: () => void }) {
  const { bestand } = useDaten()
  const [art, setArt] = useState<ImportArt>('buchungen')
  const [meldung, setMeldung] = useState<string | null>(null)

  const namen = spaltenNamen(art)
  const pflicht = new Set(pflichtSpalten[art])
  const zeilen = useMemo(() => beispielZeilen(art), [art])
  const rechts = (name: string) => rechtsbuendigeSpalten.includes(name)

  async function vorlageSpeichern() {
    setMeldung(null)
    try {
      await weitergeben(vorlageInhalt(art), vorlageName(art), vorlageName(art))
    } catch (e) {
      setMeldung(`Vorlage konnte nicht gespeichert werden: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  return (
    <div className="daten">
      <Kopf titel="Beispiel & Anleitung" zurueck={{ text: 'Daten', ausfuehren: zurueck }} />

      <Sektion fuss="Eine Datei darf auch mehrere dieser Tabellen untereinander enthalten – jeweils mit eigener Kopfzeile. Neue Tabellen erkennt die App an der Kopfzeile, Leerzeilen sind also egal – auch mitten in einer Tabelle.">
        <div className="zeile">
          <Segmente werte={arten} wert={art} setzen={setArt} titel={(a) => artTitel[a]} />
        </div>
      </Sektion>

      {/* 1. Beispieltabelle */}
      <Sektion titel="So sieht die Tabelle aus" fuss="Blau = Pflichtspalten. Die erste Zeile enthält immer die Spaltennamen. Die Reihenfolge der Spalten ist egal.">
        <div className="beispiel-rollen">
          <table className="beispiel-tabelle">
            <thead>
              <tr>
                {namen.map((n) => (
                  <th key={n} className={`${pflicht.has(n) ? 'pflicht' : ''} ${rechts(n) ? 'rechts' : ''}`}>{n}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {zeilen.map((z, i) => (
                <tr key={i}>
                  {z.map((w, j) => (
                    <td key={j} className={`zahl ${w === '' ? 'zweit' : ''} ${rechts(namen[j]) ? 'rechts' : ''}`}>{w === '' ? '–' : w}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Sektion>

      {/* 2. Spalten erklärt */}
      <Sektion titel="Die Spalten im Detail">
        {spaltenInfos(art).map((info) => (
          <div className="zeile spalten-info" key={info.name}>
            <div className="spalten-kopf">
              <strong>{info.name}</strong>
              <span className={`marke ${info.pflicht ? 'marke-pflicht' : ''}`}>{info.pflicht ? 'Pflicht' : 'optional'}</span>
            </div>
            <p>{info.text}</p>
          </div>
        ))}
      </Sektion>

      {/* 3. Erlaubte Kategorien */}
      {art !== 'kategorien' && (
        <Sektion titel="Erlaubte Kategorien" fuss="Andere Namen werden zu „Sonstiges“ – außer du legst die Kategorie vorher an oder importierst sie über die Kategorie-Tabelle.">
          {(['Einnahme', 'Ausgabe'] as BuchungsTyp[]).map((typ) => (
            <div className="zeile kategorie-gruppe" key={typ}>
              <span className="fett klein">{typ === 'Einnahme' ? 'Bei Einnahmen' : 'Bei Ausgaben'}</span>
              <div className="chips">
                {listeFuer(bestand.kategorien, typ).map((k) => (
                  <span className="chip" key={k.id} style={{ color: k.farbe, background: `${k.farbe}26` }}>
                    <Symbol name={k.symbol} groesse={14} /> {k.name}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </Sektion>
      )}

      {/* 4. Rohtext */}
      <Sektion titel="Als Text (z. B. im Texteditor)" fuss="Felder sind durch Semikolon getrennt, Beträge haben ein Komma.">
        <pre className="zeile rohtext">{beispielCSV(art)}</pre>
      </Sektion>

      {/* 5. Checkliste */}
      <Sektion titel="Checkliste vor dem Import">
        {checkliste(art).map((punkt) => (
          <div className="zeile" key={punkt}>
            <CircleCheck size={20} className="gruen daten-symbol" />
            <span className="klein-text">{punkt}</span>
          </div>
        ))}
      </Sektion>

      {/* 6. Vorlage */}
      <Sektion fuss="Öffne die Vorlage in Excel oder LibreOffice, ersetze die Beispielzeilen durch deine eigenen und speichere wieder als CSV. Noch einfacher: einen Export aus der App als Vorlage nehmen.">
        <Zeile onClick={() => void vorlageSpeichern()}>
          <span className="daten-aktion"><FileDown size={20} /> Vorlage mit diesem Beispiel speichern</span>
        </Zeile>
      </Sektion>

      {meldung && (
        <Sektion titel="Letzte Aktion">
          <div className="zeile klein zweit meldung">{meldung}</div>
        </Sektion>
      )}
    </div>
  )
}
