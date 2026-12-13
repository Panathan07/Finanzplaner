import { useEffect, useRef, useState } from 'react'
import { ArchiveRestore, ChevronRight, FileSpreadsheet, CircleQuestionMark, FileInput, RefreshCw, Send, SquareArrowDown, SquareArrowUp } from 'lucide-react'
import { Kopf, Sektion, Zeile } from '../komponenten/Liste'
import { Feld } from '../komponenten/Felder'
import { Dialog } from '../komponenten/Dialog'
import { LadeAnzeige, zeichnenLassen } from '../komponenten/LadeAnzeige'
import { aenderungen, useDaten } from '../daten/DatenKontext'
import { altdateiUebernehmen, planerAusfuehren } from '../daten/aktionen'
import { sichern } from '../daten/sicherung'
import { csvText, dateiName, fehlerText, gesamtLesen, textAusBytes, uebernehmen, type GesamtErgebnis } from '../logik/csv'
import { tabellenDatei, type TabellenFormat } from '../logik/mappe'
import { istSparkasseExport, sparkasseLesen } from '../logik/bank/sparkasse'
import { bankUebernehmen, bankVorschau, type BankVorschau, type Posten } from '../logik/bank/zuordnen'
import { BankImportAnsicht } from './daten/BankImportAnsicht'
import { SyncAnsicht, zeitText } from './sync/SyncAnsicht'
import { useSyncStatus } from '../sync/sync'
import { BeispielAnsicht } from './daten/BeispielAnsicht'
import { SicherungAnsicht, useSicherungen } from './daten/SicherungAnsicht'
import { dateienTeilbar, herunterladen, weitergeben } from './daten/teilen'
import './daten/daten.css'
import { nachOben, useTab } from '../komponenten/TabSeiten'

type Unterseite = 'sync' | 'beispiel' | 'sicherung' | null

const datumKurz = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })

function fehlerMeldung(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

/** Tab „Daten“: Synchronisierung, CSV-Export und -Import, Übernahme aus der alten App, lokale Sicherung. */
export function DatenAnsicht() {
  const [seite, setSeite] = useState<Unterseite>(null)

  // Beim Wechsel der Seite nach oben (wie ein NavigationLink)
  const { scroller } = useTab()
  useEffect(() => { nachOben(scroller) }, [seite, scroller])

  if (seite === 'sync') return <SyncAnsicht zurueck={() => setSeite(null)} />
  if (seite === 'sicherung') return <SicherungAnsicht zurueck={() => setSeite(null)} />
  if (seite === 'beispiel') return <BeispielAnsicht zurueck={() => setSeite(null)} />
  return <Uebersicht oeffnen={setSeite} />
}

function Uebersicht({ oeffnen }: { oeffnen: (s: Unterseite) => void }) {
  const { bestand, bestandErsetzen, neuLaden } = useDaten()
  const sync = useSyncStatus()
  const sicherungen = useSicherungen()
  const [ladeText, setLadeText] = useState<string | null>(null)
  const [meldung, setMeldung] = useState<string | null>(null)
  const [vorschau, setVorschau] = useState<GesamtErgebnis | null>(null)
  const [bank, setBank] = useState<BankVorschau | null>(null)
  const [teilbar] = useState(dateienTeilbar)
  const importFeld = useRef<HTMLInputElement>(null)
  const altFeld = useRef<HTMLInputElement>(null)

  // Immer der neueste Bestand – auch in Rückfragen, die vor einer Änderung geöffnet wurden
  const aktuell = useRef(bestand)
  aktuell.current = bestand

  const buchungen = bestand.buchungen
  const zeitraum = (() => {
    if (buchungen.length === 0) return null
    let min = buchungen[0].datum, max = min
    for (const b of buchungen) { if (b.datum < min) min = b.datum; if (b.datum > max) max = b.datum }
    return `${datumKurz.format(min)} – ${datumKurz.format(max)}`
  })()

  // MARK: Export

  /** perAirDrop: Teilen-Menü (bietet AirDrop an) und danach ein Hinweis für das andere Gerät */
  async function exportieren(perAirDrop = false) {
    setMeldung(null)
    const inhalt = csvText(aktuell.current.buchungen, aktuell.current.konten)
    const name = dateiName()
    try {
      if (teilbar) {
        // Ohne Wartezeit: Das Teilen-Menü darf nur direkt nach dem Tippen geöffnet werden
        const ergebnis = await weitergeben(inhalt, name, 'Buchungen')
        if (ergebnis === 'geladen') setMeldung(`Export gespeichert: ${name}`)
        if (ergebnis === 'geteilt' && perAirDrop) {
          setMeldung('Gesendet. Auf dem anderen Gerät liegt die Datei im Ordner „Downloads“ bzw. in „Dateien“ – dort in dieser App unter Daten › Importieren einlesen.')
        }
      } else {
        setLadeText('Export wird erstellt …')
        await zeichnenLassen()
        herunterladen(inhalt, name)
        setMeldung(`Export gespeichert: ${name}`)
      }
    } catch (e) {
      setMeldung(`Export fehlgeschlagen: ${fehlerMeldung(e)}`)
    } finally {
      setLadeText(null)
    }
  }

  /** Schön formatierte Tabelle (Excel / LibreOffice) – zum Lesen, nicht zum Zurückspielen */
  async function tabelleExportieren(format: TabellenFormat) {
    setMeldung(null)
    try {
      const { daten, name, typ } = tabellenDatei(aktuell.current, format)
      if (teilbar) {
        if (await weitergeben(daten, name, 'Finanzplaner', typ) === 'geladen') setMeldung(`Tabelle gespeichert: ${name}`)
      } else {
        setLadeText('Tabelle wird erstellt …')
        await zeichnenLassen()
        herunterladen(daten, name, typ)
        setMeldung(`Tabelle gespeichert: ${name}`)
      }
    } catch (e) {
      setMeldung(`Export fehlgeschlagen: ${fehlerMeldung(e)}`)
    } finally {
      setLadeText(null)
    }
  }

  // MARK: Import

  async function dateiGewaehlt(datei: File) {
    setMeldung(null)
    setLadeText('Datei wird gelesen …')
    await zeichnenLassen()
    try {
      const text = textAusBytes(new Uint8Array(await datei.arrayBuffer()))
      // Kontoauszug der Sparkasse (CSV-CAMT / CSV-MT940) → eigene Vorschau
      if (istSparkasseExport(text)) {
        const v = bankVorschau(sparkasseLesen(text, Date.now()), aktuell.current)
        if (v.posten.length === 0) setMeldung('Im Kontoauszug wurden keine gebuchten Euro-Umsätze gefunden.')
        else setBank(v)
        return
      }
      const e = gesamtLesen(text, { kategorien: aktuell.current.kategorien, konten: aktuell.current.konten })
      if (e.istLeer) {
        setMeldung('In der Datei wurden keine lesbaren Daten gefunden.' + fehlerText(e.fehlerhafteZeilen)
          + (e.unbekannteTabellen > 0 ? ` ${e.unbekannteTabellen} Tabelle(n) wurden nicht erkannt – stimmen die Spaltennamen?` : ''))
      } else {
        setVorschau(e)   // öffnet die Rückfrage
      }
    } catch (e) {
      setMeldung(fehlerMeldung(e))
    } finally {
      setLadeText(null)
    }
  }

  function vorschauText(e: GesamtErgebnis): string {
    const gefunden: string[] = []
    if (e.kategorien.length > 0) gefunden.push(`${e.kategorien.length} Kategorien`)
    if (e.auftraege.length > 0) gefunden.push(`${e.auftraege.length} Daueraufträge`)
    if (e.buchungen.length > 0) gefunden.push(`${e.buchungen.length} Buchungen`)
    let text = `Gefunden: ${gefunden.join(', ')}.`
    text += fehlerText(e.fehlerhafteZeilen)
    if (e.unbekannteTabellen > 0) text += ` ${e.unbekannteTabellen} Tabelle(n) nicht erkannt.`
    text += '\n\n„Hinzufügen“ ergänzt nur Neues – bereits Vorhandenes wird übersprungen.'
    text += '\n„Ersetzen“ ersetzt die Bereiche, die in der Datei enthalten sind, komplett.'
    return text
  }

  /** Reihenfolge: Kategorien → Daueraufträge → Buchungen, danach fällige Termine eintragen */
  async function uebernehmenAusfuehren(e: GesamtErgebnis, ersetzen: boolean) {
    setLadeText('Daten werden übernommen …')
    await zeichnenLassen()
    try {
      const b = aktuell.current
      await sichern('import', { bestand: b })
      const u = uebernehmen(b, e, ersetzen)
      await bestandErsetzen({ ...b, buchungen: u.buchungen, auftraege: u.auftraege, kategorien: u.kategorien })
      const eingetragen = await planerAusfuehren()
      if (eingetragen > 0) await neuLaden()
      // Die Zeile zu fälligen Terminen steht vor dem Fehlertext (wie in der App)
      const zeilen = [u.meldung.slice(0, u.meldung.length - fehlerText(e.fehlerhafteZeilen).length)]
      if (eingetragen > 0) zeilen.push(`${eingetragen} fällige Buchung(en) aus Daueraufträgen eingetragen.`)
      setMeldung(zeilen.join('\n') + fehlerText(e.fehlerhafteZeilen))
    } catch (err) {
      setMeldung(`Import fehlgeschlagen: ${fehlerMeldung(err)}`)
    } finally {
      setLadeText(null)
    }
  }

  async function bankAusfuehren(v: BankVorschau, posten: Posten[]) {
    setBank(null)
    setLadeText('Umsätze werden übernommen …')
    await zeichnenLassen()
    try {
      const b = aktuell.current
      await sichern('import', { bestand: b })
      const u = bankUebernehmen(b, v, posten)
      await bestandErsetzen({ ...b, buchungen: u.buchungen, kategorien: u.kategorien, auftraege: u.auftraege })
      const eingetragen = await planerAusfuehren()
      if (eingetragen > 0) await neuLaden()
      const zeilen = [`Aus dem Kontoauszug übernommen: ${u.neueBuchungen} Buchung(en).`]
      if (u.ersetzteBuchungen > 0) zeilen.push(`${u.ersetzteBuchungen} Termin(e) von Daueraufträgen mit dem Bankumsatz aktualisiert.`)
      if (u.angepassteAuftraege > 0) zeilen.push(`${u.angepassteAuftraege} Dauerauftrag/-aufträge mit neuem Betrag.`)
      if (u.neueAuftraege > 0) zeilen.push(`${u.neueAuftraege} neue(r) Dauerauftrag/-aufträge angelegt.`)
      if (eingetragen > 0) zeilen.push(`${eingetragen} fällige Buchung(en) aus Daueraufträgen eingetragen.`)
      if (u.neueKategorien > 0) zeilen.push(`${u.neueKategorien} neue Kategorie(n) angelegt.`)
      const ausgelassen = posten.length - u.neueBuchungen - u.ersetzteBuchungen
      if (ausgelassen > 0) zeilen.push(`${ausgelassen} Umsatz/Umsätze nicht übernommen (schon vorhanden oder abgewählt).`)
      setMeldung(zeilen.join('\n'))
    } catch (err) {
      setMeldung(`Import fehlgeschlagen: ${fehlerMeldung(err)}`)
    } finally {
      setLadeText(null)
    }
  }

  // MARK: Alte App

  async function altdateiGewaehlt(datei: File) {
    setMeldung(null)
    setLadeText('Daten werden übernommen …')
    await zeichnenLassen()
    try {
      await sichern('import', { bestand: aktuell.current })
      const n = await altdateiUebernehmen(await datei.text())
      await planerAusfuehren()
      await neuLaden()
      aenderungen.dispatchEvent(new Event('geaendert'))   // Synchronisierung soll davon erfahren
      setMeldung(`Aus der alten App übernommen: ${n.buchungen} Buchung(en), ${n.auftraege} Dauerauftrag/-aufträge, ${n.kategorien} Kategorie(n). Was schon da war, wurde erkannt und nicht verdoppelt.`)
    } catch (e) {
      setMeldung(`Übernahme fehlgeschlagen: ${fehlerMeldung(e)}`)
    } finally {
      setLadeText(null)
    }
  }

  const keineBuchungen = buchungen.length === 0

  return (
    <div className="daten">
      <Kopf titel="Daten" />

      <Sektion titel="Bestand">
        <Feld titel="Kategorien"><span className="zahl">{bestand.kategorien.length}</span></Feld>
        <Feld titel="Daueraufträge"><span className="zahl">{bestand.auftraege.length}</span></Feld>
        <Feld titel="Buchungen"><span className="zahl">{buchungen.length}</span></Feld>
        {zeitraum && <Feld titel="Zeitraum"><span className="zahl">{zeitraum}</span></Feld>}
      </Sektion>

      {/* Synchronisierung über eine Speicherdatei */}
      <Sektion fuss="Hält die Daten auf iPhone und Mac gleich – verschlüsselt über ein privates GitHub-Repository.">
        <Zeile onClick={() => oeffnen('sync')}>
          <span className="daten-aktion wachsen"><RefreshCw size={20} /> Synchronisierung</span>
          <span className="daten-wert">
            {sync.beschaeftigt && <span className="ladekreis daten-kreis" aria-label="Synchronisiert …" />}
            {sync.ziel ?? 'Aus'}
          </span>
          <ChevronRight size={18} className="daten-pfeil" />
        </Zeile>
      </Sektion>

      {/* CSV für Excel / LibreOffice */}
      <Sektion
        titel="Tabelle (CSV)"
        fuss={'Der Export enthält alle Buchungen als Tabelle. Über „Teilen“ geht die Datei z. B. per AirDrop ans iPhone oder an den Mac – dort hier unter „Importieren“ einlesen. Der Import liest Buchungen – und aus älteren Exporten auch Kategorien und Daueraufträge. Die Tabelle wird an ihrer Kopfzeile erkannt.\nAuch Kontoauszüge der Sparkasse lassen sich importieren: im Online-Banking unter Umsätze › Export › „CSV-CAMT“ speichern und hier wählen. Kontonummern und Referenzen werden dabei weggelassen, die Kategorien automatisch vorgeschlagen.'}
      >
        <Zeile onClick={keineBuchungen ? undefined : () => void exportieren()}>
          <span className={`daten-aktion ${keineBuchungen ? 'daten-aus' : ''}`}><SquareArrowUp size={20} /> Buchungen exportieren</span>
        </Zeile>
        {teilbar && (
          <Zeile onClick={keineBuchungen ? undefined : () => void exportieren(true)}>
            <span className={`daten-aktion ${keineBuchungen ? 'daten-aus' : ''}`}><Send size={20} /> Teilen (AirDrop …)</span>
          </Zeile>
        )}
        <Zeile onClick={() => importFeld.current?.click()}>
          <span className="daten-aktion"><SquareArrowDown size={20} /> Importieren</span>
        </Zeile>
      </Sektion>
      <input
        ref={importFeld}
        type="file"
        accept=".csv,.tsv,.txt,text/csv"
        hidden
        onChange={(ev) => {
          const f = ev.target.files?.[0]
          ev.target.value = ''   // dieselbe Datei soll erneut wählbar sein
          if (f) void dateiGewaehlt(f)
        }}
      />

      <Sektion fuss={'Die Dateien lassen sich mit Excel oder LibreOffice Calc öffnen. Zum Zurückspielen wieder als CSV speichern:\nExcel: Datei › Speichern unter › „CSV UTF-8“.\nLibreOffice: Datei › Speichern unter › „Text CSV“, Feldtrenner Semikolon.'}>
        <Zeile onClick={() => oeffnen('beispiel')}>
          <span className="daten-aktion wachsen"><CircleQuestionMark size={20} /> Beispiel & Anleitung ansehen</span>
          <ChevronRight size={18} className="daten-pfeil" />
        </Zeile>
      </Sektion>

      {/* Formatierte Tabelle zum Lesen */}
      <Sektion
        titel="Tabelle zum Ansehen"
        fuss="Ein Blatt pro Jahr mit Jahresübersicht und den zwölf Monaten als Tabellen nebeneinander, dazu Kategorien und Daueraufträge – zum Lesen, Ausdrucken und Auswerten. Zum Zurückspielen in die App bitte den CSV-Export verwenden."
      >
        <Zeile onClick={keineBuchungen ? undefined : () => void tabelleExportieren('xlsx')}>
          <span className={`daten-aktion ${keineBuchungen ? 'daten-aus' : ''}`}><FileSpreadsheet size={20} /> Als Excel-Datei (.xlsx)</span>
        </Zeile>
        <Zeile onClick={keineBuchungen ? undefined : () => void tabelleExportieren('ods')}>
          <span className={`daten-aktion ${keineBuchungen ? 'daten-aus' : ''}`}><FileSpreadsheet size={20} /> Als LibreOffice-Datei (.ods)</span>
        </Zeile>
      </Sektion>

      {/* Speicherdatei der bisherigen App */}
      <Sektion
        titel="Bisherige App"
        fuss="Auf dem Mac in der alten App einmal „Jetzt synchronisieren“, dann hier die Datei „Finanzen-Sync.json“ aus iCloud Drive wählen."
      >
        <Zeile onClick={() => altFeld.current?.click()}>
          <span className="daten-aktion"><FileInput size={20} /> Aus alter App übernehmen …</span>
        </Zeile>
      </Sektion>
      <input
        ref={altFeld}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(ev) => {
          const f = ev.target.files?.[0]
          ev.target.value = ''
          if (f) void altdateiGewaehlt(f)
        }}
      />

      <Sektion fuss="Regelmäßige Kopien aller Daten auf diesem Gerät – zum Zurückholen, falls etwas verloren geht.">
        <Zeile onClick={() => oeffnen('sicherung')}>
          <span className="daten-aktion wachsen"><ArchiveRestore size={20} /> Lokale Sicherung</span>
          <span className="daten-wert">{sicherungen ? (sicherungen[0] ? zeitText(sicherungen[0].datum) : 'Noch keine') : ''}</span>
          <ChevronRight size={18} className="daten-pfeil" />
        </Zeile>
      </Sektion>

      {meldung && (
        <div className="einblenden">
          <Sektion titel="Letzte Aktion">
            <div className="zeile klein zweit meldung">{meldung}</div>
          </Sektion>
        </div>
      )}

      {vorschau && (
        <Dialog
          titel="Import"
          text={vorschauText(vorschau)}
          knoepfe={[
            { text: 'Hinzufügen', ausfuehren: () => void uebernehmenAusfuehren(vorschau, false) },
            { text: 'Ersetzen', destruktiv: true, ausfuehren: () => void uebernehmenAusfuehren(vorschau, true) },
          ]}
          schliessen={() => setVorschau(null)}
        />
      )}

      {bank && (
        <BankImportAnsicht vorschau={bank} schliessen={() => setBank(null)} uebernehmen={(p) => void bankAusfuehren(bank, p)} />
      )}

      <LadeAnzeige text={ladeText} />
    </div>
  )
}
