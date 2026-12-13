/** CSV-Tabellen lesen: Buchungen, Daueraufträge und Kategorien – mit Fehlerliste */
import {
  BARGELD, GIROKONTO, UMBUCHUNG, neueKennung, type Buchung, type Dauerauftrag, type EndeArt, type Kategorie,
  type Konto, type Zeitpunkt,
} from '../../daten/modelle'
import { plusJahre, tagesAnfang } from '../datum'
import { buchungsKennung, termine } from '../planer'
import { type GesamtErgebnis, type ImportArt, ImportFehler, type LeseOptionen } from './typen'
import {
  betragLesen, datumAusMonatUndTag, datumLesen, endeArtLesen, farbeLesen, farbpalette, ganzzahl, istJa,
  istLeereZeile, rhythmusLesen, standardKategorien, trennerErkennen, trimmen, typLesen, uuidLesen, zerlegen,
  type Zuordnung, zuordnung,
} from './lesen'

interface TeilErgebnis<T> { zeilen: T[]; fehlerhafteZeilen: number[] }

function spaltenFinder(kopf: string[]) {
  const namen = kopf.map((k) => trimmen(k).toLowerCase())
  return (moeglich: string[]): number | null => {
    const i = namen.findIndex((n) => moeglich.includes(n))
    return i < 0 ? null : i
  }
}

function feldLeser(zeile: string[]) {
  return (i: number | null): string => (i === null || i >= zeile.length ? '' : trimmen(zeile[i]))
}

/** Kontoname → Kennung (Name eines vorhandenen Kontos bzw. „Girokonto“/„Bargeld“); undefined = unbekannt */
type KontoLeser = (name: string) => string | undefined
function kontoLeser(konten: Pick<Konto, 'kennung' | 'name'>[]): KontoLeser {
  return (name) => {
    const n = name.trim().toLowerCase()
    const k = konten.find((x) => x.name.trim().toLowerCase() === n)
    if (k) return k.kennung
    if (n === 'girokonto') return GIROKONTO
    if (n === 'bargeld') return BARGELD
    return undefined
  }
}

const mitNotiz = (notiz: string, zusatz: string) => (notiz === '' ? zusatz : `${notiz} – ${zusatz}`)

function buchungenLesen(tabelle: string[][], versatz: number, zuordnen: Zuordnung, kontoAus: KontoLeser): TeilErgebnis<Buchung> {
  if (tabelle.length === 0) throw new ImportFehler('leer')
  const spalte = spaltenFinder(tabelle[0])
  // Datum kommt aus „Monat“ + „Tag“ – ältere Dateien mit „Datum“-Spalte gehen weiterhin
  const iMonat = spalte(['monat', 'month'])
  const iTag = spalte(['tag', 'day'])
  const iDatum = spalte(['datum', 'date', 'buchungstag'])
  const hatMonatUndTag = iMonat !== null && iTag !== null
  const iBetrag = spalte(['betrag', 'amount', 'summe', 'wert', 'betrag (€)', 'betrag in €'])
  if (iBetrag === null || (!hatMonatUndTag && iDatum === null)) throw new ImportFehler('spaltenFehlen')
  const iTyp = spalte(['typ', 'art', 'type'])
  const iKategorie = spalte(['kategorie', 'category'])
  const iTitel = spalte(['bezeichnung', 'titel', 'beschreibung', 'name', 'verwendungszweck'])
  const iWiederkehrend = spalte(['wiederkehrend', 'monatlich'])
  const iNotiz = spalte(['notiz', 'notizen', 'bemerkung', 'note'])
  const iAuftrag = spalte(['dauerauftrag-id', 'dauerauftrag', 'auftrag-id'])
  const iKonto = spalte(['konto'])
  const iGegenkonto = spalte(['gegenkonto', 'nach konto'])

  const ergebnis: TeilErgebnis<Buchung> = { zeilen: [], fehlerhafteZeilen: [] }
  tabelle.forEach((zeile, index) => {
    if (index === 0 || istLeereZeile(zeile)) return
    const feld = feldLeser(zeile)

    let datum: Zeitpunkt | null = null
    if (hatMonatUndTag) datum = datumAusMonatUndTag(feld(iMonat), feld(iTag))
    if (datum === null && iDatum !== null) datum = datumLesen(feld(iDatum))

    const roh = betragLesen(feld(iBetrag))
    if (datum === null || roh === null || roh === 0) {
      ergebnis.fehlerhafteZeilen.push(index + 1 + versatz)
      return
    }
    // Ohne Typ-Spalte entscheidet das Vorzeichen: negativ = Ausgabe
    let typ = typLesen(feld(iTyp)) ?? (roh < 0 ? 'Ausgabe' : 'Einnahme')
    const auftragID = uuidLesen(feld(iAuftrag))

    // Konten: unbekannte Namen bleiben in der Notiz, die Buchung zählt dann fürs Girokonto
    const kontoText = feld(iKonto), gegenText = feld(iGegenkonto)
    const von = kontoText === '' ? GIROKONTO : kontoAus(kontoText)
    const nach = gegenText === '' ? null : kontoAus(gegenText)
    const umbuchung = nach !== null && nach !== undefined && von !== undefined && nach !== von
    let kategorie: string, notiz: string
    if (umbuchung) {
      typ = 'Ausgabe'
      kategorie = UMBUCHUNG
      notiz = feld(iNotiz)
    } else {
      // „Umbuchung“ ohne erkennbares Zielkonto wird eine normale Buchung
      ;[kategorie, notiz] = zuordnen(nach === null ? feld(iKategorie) : '', typ, feld(iNotiz))
      if (nach !== null) notiz = mitNotiz(notiz, `Umbuchung nach „${gegenText}“`)
    }
    if (von === undefined) notiz = mitNotiz(notiz, `Konto: ${kontoText}`)
    const konto = von === undefined || von === GIROKONTO ? null : von

    ergebnis.zeilen.push({
      kennung: auftragID ? buchungsKennung(auftragID, datum) : neueKennung(),
      titel: feld(iTitel),
      betrag: Math.abs(roh),
      datum,
      typ,
      kategorie,
      notiz,
      // Buchungen aus einem Dauerauftrag nicht zusätzlich als „alt-wiederkehrend“ markieren
      wiederkehrend: auftragID === null && istJa(feld(iWiederkehrend)),
      dauerauftragID: auftragID,
      ...(konto !== null ? { konto } : {}),
      ...(umbuchung ? { gegenkonto: nach } : {}),
    })
  })
  return ergebnis
}

function auftraegeLesen(tabelle: string[][], versatz: number, zuordnen: Zuordnung, jetzt: Zeitpunkt): TeilErgebnis<Dauerauftrag> {
  if (tabelle.length === 0) throw new ImportFehler('leer')
  const spalte = spaltenFinder(tabelle[0])
  const iBetrag = spalte(['betrag', 'amount', 'summe'])
  const iRhythmus = spalte(['rhythmus', 'intervall', 'wiederholung', 'turnus'])
  const iStart = spalte(['erster termin', 'start', 'beginn', 'ab', 'startdatum'])
  if (iBetrag === null || iRhythmus === null || iStart === null) throw new ImportFehler('auftragSpaltenFehlen')
  const iTyp = spalte(['typ', 'art', 'type'])
  const iKategorie = spalte(['kategorie', 'category'])
  const iTitel = spalte(['bezeichnung', 'titel', 'name', 'beschreibung'])
  const iEndet = spalte(['endet', 'ende'])
  const iEnddatum = spalte(['enddatum', 'bis'])
  const iAnzahl = spalte(['anzahl', 'termine', 'anzahl termine'])
  const iPausiert = spalte(['pausiert', 'pause'])
  const iGebucht = spalte(['eingetragen bis', 'gebucht bis'])
  const iNotiz = spalte(['notiz', 'notizen', 'bemerkung'])
  const iID = spalte(['id', 'kennung', 'dauerauftrag-id'])

  const ergebnis: TeilErgebnis<Dauerauftrag> = { zeilen: [], fehlerhafteZeilen: [] }
  tabelle.forEach((zeile, index) => {
    if (index === 0 || istLeereZeile(zeile)) return
    const feld = feldLeser(zeile)

    const roh = betragLesen(feld(iBetrag))
    const rhythmus = rhythmusLesen(feld(iRhythmus))
    const start = datumLesen(feld(iStart), jetzt)
    if (roh === null || roh === 0 || rhythmus === null || start === null) {
      ergebnis.fehlerhafteZeilen.push(index + 1 + versatz)
      return
    }
    const typ = typLesen(feld(iTyp)) ?? (roh < 0 ? 'Ausgabe' : 'Einnahme')
    const [kategorie, notiz] = zuordnen(feld(iKategorie), typ, feld(iNotiz))

    // Ende: aus der Spalte „Endet“ – oder automatisch aus Enddatum / Anzahl
    const enddatum = datumLesen(feld(iEnddatum), jetzt)
    const anzahl = ganzzahl(feld(iAnzahl))
    let endeArt: EndeArt = endeArtLesen(feld(iEndet))
      ?? (enddatum !== null ? 'datum' : anzahl !== null ? 'anzahl' : 'nie')
    if (endeArt === 'datum' && enddatum === null) endeArt = 'nie'
    if (endeArt === 'anzahl' && (anzahl ?? 0) < 1) endeArt = 'nie'

    const a: Dauerauftrag = {
      kennung: uuidLesen(feld(iID)) ?? neueKennung(),
      titel: feld(iTitel),
      betrag: Math.abs(roh),
      typ,
      kategorie,
      notiz,
      start,
      intervall: rhythmus[0],
      einheit: rhythmus[1],
      endeArt,
      ende: enddatum ?? plusJahre(start, 1),
      anzahl: Math.max(anzahl ?? 12, 1),
      pausiert: istJa(feld(iPausiert)),
      gebuchtBis: datumLesen(feld(iGebucht), jetzt),
      erstelltAm: jetzt,
    }
    // Ohne „Eingetragen bis“: Termine vor heute nicht nachtragen (sonst entstehen Doppelte)
    if (a.gebuchtBis === null) a.gebuchtBis = termine(a, null, tagesAnfang(jetzt) - 1000).at(-1) ?? null
    ergebnis.zeilen.push(a)
  })
  return ergebnis
}

function kategorienLesen(tabelle: string[][], versatz: number): TeilErgebnis<Kategorie> {
  if (tabelle.length === 0) throw new ImportFehler('leer')
  const spalte = spaltenFinder(tabelle[0])
  const iTyp = spalte(['typ', 'art', 'type'])
  const iName = spalte(['name', 'kategorie', 'category'])
  if (iTyp === null || iName === null) throw new ImportFehler('kategorieSpaltenFehlen')
  const iSymbol = spalte(['symbol', 'icon', 'sf-symbol'])
  const iFarbe = spalte(['farbe', 'color', 'hex'])
  const iPosition = spalte(['position', 'reihenfolge', 'nr'])

  const fehlerhafteZeilen: number[] = []
  const gelesen: { k: Kategorie; position: number; zeile: number }[] = []
  const gesehen = new Set<string>()

  tabelle.forEach((zeile, index) => {
    if (index === 0 || istLeereZeile(zeile)) return
    const feld = feldLeser(zeile)
    const name = feld(iName)
    const typ = typLesen(feld(iTyp))
    if (typ === null || name === '') {
      fehlerhafteZeilen.push(index + 1 + versatz)
      return
    }
    // Doppelte (gleicher Name beim gleichen Typ) nur einmal übernehmen
    const schluessel = `${typ}|${name.toLowerCase()}`
    if (gesehen.has(schluessel)) return
    gesehen.add(schluessel)

    // Symbol: Text aus der Datei (evtl. noch ein SF-Symbol – die Umsetzung auf Lucide folgt später)
    const symbol = feld(iSymbol) || 'tag'
    // Farbe: aus der Datei, sonst reihum aus der Palette
    const farbe = farbeLesen(feld(iFarbe)) ?? farbpalette[gelesen.length % farbpalette.length]
    const position = ganzzahl(feld(iPosition)) ?? Number.MAX_SAFE_INTEGER
    gelesen.push({ k: { id: neueKennung(), name, typ, symbol, farbe }, position, zeile: index })
  })

  // Nach Position sortieren (ohne Position: Reihenfolge der Datei)
  const zeilen = gelesen
    .sort((a, b) => (a.position !== b.position ? a.position - b.position : a.zeile - b.zeile))
    .map((g) => g.k)
  return { zeilen, fehlerhafteZeilen }
}

/**
 * Ist die Zeile eine Kopfzeile – und wenn ja, von welcher Tabelle?
 * Es müssen mindestens zwei typische Spaltennamen als eigene Zellen vorkommen.
 */
export function tabellenArt(zeile: string[]): ImportArt | null {
  const n = new Set(zeile.map((f) => trimmen(f).toLowerCase()))
  const betrag = n.has('betrag') || n.has('amount')
  if (betrag && (n.has('rhythmus') || n.has('erster termin'))) return 'auftraege'
  if (betrag && (n.has('monat') || n.has('tag') || n.has('datum'))) return 'buchungen'
  if (!betrag && n.has('typ') && n.has('name')) return 'kategorien'
  return null
}

/**
 * Liest eine Datei mit einer oder mehreren Tabellen untereinander (Buchungen, Daueraufträge, Kategorien).
 * Eine neue Tabelle beginnt dort, wo eine Kopfzeile steht – Leerzeilen sind egal.
 * Wirft `ImportFehler` wie Swift: „leer“, wenn nichts gefunden wurde, oder wenn einer erkannten
 * Tabelle Pflichtspalten fehlen.
 */
export function gesamtLesen(text: string, optionen: LeseOptionen = {}): GesamtErgebnis {
  const jetzt = optionen.jetzt ?? Date.now()
  const sauber = text.startsWith('﻿') ? text.slice(1) : text
  const tabelle = zerlegen(sauber, trennerErkennen(sauber))

  // Blöcke bilden
  const bloecke: { art: ImportArt; start: number; zeilen: string[][] }[] = []
  let unbekannteTabellen = 0
  let block: { art: ImportArt; start: number; zeilen: string[][] } | null = null
  tabelle.forEach((zeile, i) => {
    const art = tabellenArt(zeile)
    if (art !== null) {
      // Kopfzeile gefunden → neue Tabelle beginnen
      block = { art, start: i, zeilen: [zeile] }
      bloecke.push(block)
    } else if (block) {
      // Datenzeile (Leerzeilen bleiben drin, damit die Zeilennummern stimmen)
      block.zeilen.push(zeile)
    } else if (!istLeereZeile(zeile)) {
      // Daten vor der ersten Kopfzeile können keiner Tabelle zugeordnet werden
      unbekannteTabellen = Math.max(unbekannteTabellen, 1)
    }
  })

  // Kategorien zuerst, damit Buchungen/Aufträge derselben Datei sie schon kennen
  const kategorien: Kategorie[] = []
  const fehler: number[] = []
  for (const b of bloecke.filter((b) => b.art === 'kategorien')) {
    const e = kategorienLesen(b.zeilen, b.start)
    kategorien.push(...e.zeilen)
    fehler.push(...e.fehlerhafteZeilen)
  }
  const zuordnen = zuordnung([...(optionen.kategorien ?? standardKategorien), ...kategorien])

  const buchungen: Buchung[] = []
  const auftraege: Dauerauftrag[] = []
  for (const b of bloecke) {
    if (b.art === 'buchungen') {
      const e = buchungenLesen(b.zeilen, b.start, zuordnen, kontoLeser(optionen.konten ?? []))
      buchungen.push(...e.zeilen)
      fehler.push(...e.fehlerhafteZeilen)
    } else if (b.art === 'auftraege') {
      const e = auftraegeLesen(b.zeilen, b.start, zuordnen, jetzt)
      auftraege.push(...e.zeilen)
      fehler.push(...e.fehlerhafteZeilen)
    }
  }

  const istLeer = kategorien.length === 0 && auftraege.length === 0 && buchungen.length === 0
  if (istLeer && unbekannteTabellen === 0) throw new ImportFehler('leer')
  return {
    buchungen,
    kategorien,
    auftraege,
    fehlerhafteZeilen: fehler.sort((a, b) => a - b),
    unbekannteTabellen,
    istLeer,
  }
}
