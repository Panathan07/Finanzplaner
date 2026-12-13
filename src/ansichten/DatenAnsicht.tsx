import { useEffect, useRef, useState } from 'react'
import { ArchiveRestore, ChevronRight, FlaskConical, History, FileSpreadsheet, CircleQuestionMark, FileInput, RefreshCw, Send, SquareArrowDown, SquareArrowUp } from 'lucide-react'
import { Kopf, Sektion, Zeile } from '../komponenten/Liste'
import { Feld } from '../komponenten/Felder'
import { Dialog } from '../komponenten/Dialog'
import { LadeAnzeige, zeichnenLassen } from '../komponenten/LadeAnzeige'
import { useDaten } from '../daten/DatenKontext'
import { aenderungMelden } from '../daten/ereignisse'
import { altdateiUebernehmen, planerAusfuehren } from '../daten/aktionen'
import { sichern } from '../daten/sicherung'
import { csvText, dateiName, fehlerText, gesamtLesen, textAusBytes, uebernehmen, type GesamtErgebnis } from '../logik/csv'
import { tabellenDatei, type TabellenFormat } from '../logik/mappe'
import { istSparkasseExport, sparkasseLesen } from '../logik/bank/sparkasse'
import { bankUebernehmen, umbuchungGegen } from '../logik/bank/zuordnen'
import { erkennungMerken, kontenErkennen } from '../logik/bank/erkennung'
import type { BankDatei } from '../logik/bank/sparkasse'
import { mitStand, neuesKonto } from '../logik/konten'
import { BARGELD, GIROKONTO, type Konto } from '../daten/modelle'
import type { Bestand } from '../daten/modelle'
import { BankImportAnsicht, type BankAuswahl } from './daten/BankImportAnsicht'
import { SyncAnsicht, zeitText } from './sync/SyncAnsicht'
import { useSyncStatus } from '../sync/sync'
import { BeispielAnsicht } from './daten/BeispielAnsicht'
import { SicherungAnsicht, useSicherungen } from './daten/SicherungAnsicht'
import { ProtokollAnsicht } from './daten/ProtokollAnsicht'
import { DEMO, demoAdresse } from '../daten/demo'
import { demoBestand } from '../anwendung/demo'
import { dateienTeilbar, herunterladen, weitergeben } from './daten/teilen'
import './daten/daten.css'
import { nachOben, useTab } from '../komponenten/TabSeiten'

type Unterseite = 'sync' | 'beispiel' | 'sicherung' | 'protokoll' | null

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
  if (seite === 'protokoll') return <ProtokollAnsicht zurueck={() => setSeite(null)} />
  return <Uebersicht oeffnen={setSeite} />
}

function Uebersicht({ oeffnen }: { oeffnen: (s: Unterseite) => void }) {
  const { bestand, bestandErsetzen, neuLaden, rueckgaengigAnbieten } = useDaten()
  const sync = useSyncStatus()
  const sicherungen = useSicherungen()
  const [ladeText, setLadeText] = useState<string | null>(null)
  const [meldung, setMeldung] = useState<string | null>(null)
  const [vorschau, setVorschau] = useState<GesamtErgebnis | null>(null)
  const [bank, setBank] = useState<{ datei: BankDatei; treffer: Map<string, string>; bestand: Bestand; jetzt: number } | null>(null)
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
        const jetzt = Date.now()
        const d = sparkasseLesen(text, jetzt)
        if (d.umsaetze.length === 0) { setMeldung('Im Kontoauszug wurden keine gebuchten Euro-Umsätze gefunden.'); return }
        // Eigene Konten wiedererkennen (Nummern bleiben nur im Speicher)
        setLadeText('Konten werden erkannt …')
        await zeichnenLassen()
        const nummern = d.umsaetze.flatMap((u) => [u.auftragskonto ?? '', u.gegenkonto ?? ''])
        const treffer = await kontenErkennen(nummern, aktuell.current.konten)
        setBank({ datei: d, treffer, bestand: aktuell.current, jetzt })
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
      rueckgaengigAnbieten('Import abgeschlossen', b)
      setMeldung(zeilen.join('\n') + fehlerText(e.fehlerhafteZeilen))
    } catch (err) {
      setMeldung(`Import fehlgeschlagen: ${fehlerMeldung(err)}`)
    } finally {
      setLadeText(null)
    }
  }

  async function bankAusfuehren({ vorschau: v, posten, neueKonten, zuordnung, staende }: BankAuswahl) {
    setBank(null)
    setLadeText('Umsätze werden übernommen …')
    await zeichnenLassen()
    try {
      const b = aktuell.current
      await sichern('import', { bestand: b })
      const u = bankUebernehmen(b, v, posten)

      // Konten: neue anlegen, Kontonummern (als Hash) merken, Stand laut Bank übernehmen
      let konten: Konto[] = [...b.konten]
      const holen = (kennung: string): Konto | undefined => konten.find((k) => k.kennung === kennung)
        ?? neueKonten.find((k) => k.kennung === kennung)
        ?? (kennung === GIROKONTO ? neuesKonto('giro') : kennung === BARGELD ? neuesKonto('bar') : undefined)
      const setzen = (k: Konto) => {
        konten = konten.some((x) => x.kennung === k.kennung) ? konten.map((x) => (x.kennung === k.kennung ? k : x)) : [...konten, k]
      }
      const benutzt = new Set(u.buchungen.flatMap((x) => [x.konto ?? GIROKONTO, x.gegenkonto ?? GIROKONTO]))
      for (const k of neueKonten) if (benutzt.has(k.kennung) || zuordnung.some((z) => z.kennung === k.kennung)) setzen(k)
      for (const z of zuordnung) {
        const k = holen(z.kennung)
        if (k) setzen(await erkennungMerken(k, z.nummer))
      }
      // Gegenkonto einer übernommenen Umbuchung ist ein eigenes Konto → Nummer merken (Bargeld hat keine)
      for (const p of posten) {
        const gegen = p.aktiv && p.status === 'neu' ? umbuchungGegen(p) : null
        if (!gegen || gegen === BARGELD || p.nummern.gegen === '') continue
        const k = holen(gegen)
        if (k) setzen(await erkennungMerken(k, p.nummern.gegen))
      }
      for (const s of staende) {
        const k = holen(s.kennung)
        if (k) setzen(mitStand(k, s.stand, Date.now(), u.buchungen))
      }

      await bestandErsetzen({ ...b, buchungen: u.buchungen, kategorien: u.kategorien, auftraege: u.auftraege, konten })
      const eingetragen = await planerAusfuehren()
      if (eingetragen > 0) await neuLaden()
      const zeilen = [`Aus dem Kontoauszug übernommen: ${u.neueBuchungen} Buchung(en).`]
      if (u.ersetzteBuchungen > 0) zeilen.push(`${u.ersetzteBuchungen} Termin(e) von Daueraufträgen mit dem Bankumsatz aktualisiert.`)
      if (u.angepassteAuftraege > 0) zeilen.push(`${u.angepassteAuftraege} Dauerauftrag/-aufträge mit neuem Betrag.`)
      if (u.neueAuftraege > 0) zeilen.push(`${u.neueAuftraege} neue(r) Dauerauftrag/-aufträge angelegt.`)
      if (eingetragen > 0) zeilen.push(`${eingetragen} fällige Buchung(en) aus Daueraufträgen eingetragen.`)
      if (u.neueKategorien > 0) zeilen.push(`${u.neueKategorien} neue Kategorie(n) angelegt.`)
      const neuAngelegt = konten.filter((k) => !b.konten.some((x) => x.kennung === k.kennung) && k.art !== 'giro')
      if (neuAngelegt.length > 0) zeilen.push(`Neues Konto: ${neuAngelegt.map((k) => `„${k.name}“`).join(', ')} (im Tab „Vermögen“).`)
      if (staende.length > 0) zeilen.push('Kontostand laut Bank übernommen.')
      const ausgelassen = posten.length - u.neueBuchungen - u.ersetzteBuchungen
      if (ausgelassen > 0) zeilen.push(`${ausgelassen} Umsatz/Umsätze nicht übernommen (schon vorhanden oder abgewählt).`)
      rueckgaengigAnbieten('Kontoauszug übernommen', b)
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
      await neuLaden('Import')
      aenderungMelden()   // Synchronisierung soll davon erfahren
      setMeldung(`Aus der alten App übernommen: ${n.buchungen} Buchung(en), ${n.auftraege} Dauerauftrag/-aufträge, ${n.kategorien} Kategorie(n). Was schon da war, wurde erkannt und nicht verdoppelt.`)
    } catch (e) {
      setMeldung(`Übernahme fehlgeschlagen: ${fehlerMeldung(e)}`)
    } finally {
      setLadeText(null)
    }
  }

  const keineBuchungen = buchungen.length === 0

  /** Demo-Modus: erfundene Daten neu anlegen (fällige Termine trägt der Planer ein) */
  async function demoNeu() {
    setLadeText('Demo wird aufgesetzt …')
    await zeichnenLassen()
    try {
      await bestandErsetzen(demoBestand(), 'Import')
      await planerAusfuehren()
      setMeldung('Demo-Daten neu angelegt.')
    } finally {
      setLadeText(null)
    }
  }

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
        fuss={'Der Export enthält alle Buchungen als Tabelle. Über „Teilen“ geht die Datei z. B. per AirDrop ans iPhone oder an den Mac – dort hier unter „Importieren“ einlesen. Der Import liest Buchungen – und aus älteren Exporten auch Kategorien und Daueraufträge. Die Tabelle wird an ihrer Kopfzeile erkannt.\nAuch Kontoauszüge der Sparkasse lassen sich importieren: im Online-Banking unter Umsätze › Export › „CSV-CAMT“ speichern und hier wählen. Kontonummern und Referenzen werden dabei weggelassen, die Kategorien automatisch vorgeschlagen. Die App erkennt, von welchem deiner Konten der Auszug stammt, und Umbuchungen zwischen deinen Konten.'}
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
        <Zeile onClick={() => oeffnen('protokoll')}>
          <span className="daten-aktion wachsen"><History size={20} /> Änderungsprotokoll</span>
          <ChevronRight size={18} className="daten-pfeil" />
        </Zeile>
      </Sektion>

      {DEMO ? (
        <Sektion titel="Demo-Modus" fuss="Erfundene Daten in einer eigenen Datenbank – deine echten Daten bleiben unberührt. Synchronisierung ist hier gesperrt.">
          <Zeile onClick={() => void demoNeu()}>
            <span className="daten-aktion"><FlaskConical size={20} /> Demo neu aufsetzen</span>
          </Zeile>
          <Zeile onClick={() => location.assign(demoAdresse(false))}>
            <span className="daten-aktion">Demo verlassen</span>
          </Zeile>
        </Sektion>
      ) : (
        <Sektion fuss="Öffnet die App mit erfundenen Daten in einer eigenen Datenbank – zum Ausprobieren, ohne deine Daten anzufassen.">
          <Zeile onClick={() => location.assign(demoAdresse(true))}>
            <span className="daten-aktion"><FlaskConical size={20} /> Demo ausprobieren</span>
          </Zeile>
        </Sektion>
      )}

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
        <BankImportAnsicht {...bank} schliessen={() => setBank(null)} uebernehmen={(a) => void bankAusfuehren(a)} />
      )}

      <LadeAnzeige text={ladeText} />
    </div>
  )
}
