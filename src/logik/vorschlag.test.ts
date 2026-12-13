import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { Buchung, BuchungsTyp, Kategorie } from '../daten/modelle'
import { FARBEN, standardKategorien } from './kategorien'
import {
  ablehnen,
  ablehnungsSchluessel,
  abgelehntAlsListe,
  FUELLWOERTER,
  normalisiert,
  passt,
  symbolFuer,
  THEMEN,
  verlaufAus,
  vorschlagen,
  woerterVon,
  type Ergebnis,
  type Verlauf,
} from './vorschlag'

const JETZT = new Date(2026, 11, 11).getTime()
const TAG = 86_400_000
const leer: Verlauf = new Map()
const std = standardKategorien()

function buchung(titel: string, kategorie: string, typ: BuchungsTyp = 'Ausgabe', tageAlt = 10): Buchung {
  return {
    kennung: titel + kategorie + tageAlt,
    titel,
    betrag: 100,
    datum: JETZT - tageAlt * TAG,
    typ,
    kategorie,
    notiz: '',
    wiederkehrend: false,
    dauerauftragID: null,
  }
}

function kat(name: string, typ: BuchungsTyp = 'Ausgabe'): Kategorie {
  return { id: name + typ, name, typ, symbol: 'tag', farbe: '#000000' }
}

/** Vorschlag mit Standard-Kategorien ohne Verlauf */
function v(titel: string, typ: BuchungsTyp = 'Ausgabe', abgelehnt: Set<string> = new Set()): Ergebnis | null {
  return vorschlagen(titel, typ, leer, std, abgelehnt)
}
const vorhanden = (name: string, grund: 'verlauf' | 'bezeichnung' = 'bezeichnung') => ({ art: 'vorhanden', name, grund })
const neu = (name: string, symbol: string) => expect.objectContaining({ art: 'neu', name, symbol })

const ICONS = fileURLToPath(new URL('../../node_modules/lucide-react/dist/esm/icons/', import.meta.url))
const iconExistiert = (name: string) => existsSync(ICONS + name + '.mjs')

describe('normalisiert', () => {
  it('Kleinbuchstaben, Umlaute, ß, ae/oe/ue, Leerzeichen', () => {
    expect(normalisiert('  Bäckerei Müller ')).toBe('backerei muller')
    expect(normalisiert('Straße')).toBe('strasse')
    expect(normalisiert('Mueller Oetker Baer')).toBe('muller otker bar')
    expect(normalisiert('Café Crêpes')).toBe('cafe crepes')
    expect(normalisiert('Søstrene Grene')).toBe('sostrene grene')
  })
  it('Wörter trennen außer an Buchstaben, Ziffern und &', () => {
    expect(woerterVon('h&m t-shirt e.on disney+ 1&1')).toEqual(['h&m', 't', 'shirt', 'e', 'on', 'disney', '1&1'])
  })
})

describe('Themen-Liste (vollständig aus Swift)', () => {
  it('36 Themen in Swift-Reihenfolge', () => {
    expect(THEMEN.map((t) => t.name)).toEqual([
      'Lebensmittel', 'Restaurant', 'Transport', 'Miete', 'Nebenkosten', 'Handy & Internet', 'Abos',
      'Versicherung', 'Kleidung', 'Gesundheit', 'Drogerie', 'Freizeit', 'Sport', 'Haushalt', 'Technik',
      'Online-Shopping', 'Post & Versand', 'Bildung', 'Reisen', 'Geschenke', 'Kinder', 'Haustier', 'Spenden',
      'Sparen', 'Kredit & Raten', 'Bargeld', 'Steuern & Gebühren',
      'Gehalt', 'Nebenjob', 'Geschenk', 'Erstattung', 'Zinsen & Dividenden', 'Zuschüsse', 'Rente', 'Verkauf',
      'Mieteinnahmen',
    ])
    expect(THEMEN.filter((t) => t.typ === 'Einnahme')).toHaveLength(9)
  })
  it('Stichwörter vollständig (Stichproben Anfang/Ende, Anzahl)', () => {
    const lm = THEMEN[0]
    expect(lm.stichwoerter[0]).toBe('lebensmittel')
    expect(lm.stichwoerter.at(-1)).toBe('konserven')
    expect(lm.stichwoerter).toContain('getranke hoffmann')
    expect(lm.stichwoerter).toHaveLength(144)
    expect(THEMEN.at(-1)!.stichwoerter).toEqual([
      'miete', 'mieteinnahme', 'mieteinnahmen', 'untervermietung', 'untermieter', 'vermietung', 'airbnb einnahme',
    ])
    const gesamt = THEMEN.reduce((s, t) => s + t.stichwoerter.length, 0)
    expect(gesamt).toBe(1244) // 1228 aus der Swift-App + 10 Gastronomie-Wörter + „gamestop“ + 5 Dividenden-Wörter für den Bank-Import
    // keine leeren oder ungetrimmten Stichwörter
    for (const t of THEMEN) for (const s of t.stichwoerter) expect(s).toBe(s.trim())
  })
  it('alle Themen-Symbole gibt es in lucide-react', () => {
    for (const t of THEMEN) expect(iconExistiert(t.symbol), t.symbol).toBe(true)
  })
  it('Füllwörter sind normalisiert', () => {
    expect(FUELLWOERTER.has('uberweisung')).toBe(true)
    expect(FUELLWOERTER.has('marz')).toBe(true)
    expect(FUELLWOERTER.has('dezember')).toBe(true)
  })
})

describe('passt (Stichwort-Regeln)', () => {
  it('kurze Stichwörter (< 4) nur als ganzes Wort', () => {
    expect(passt('dm', ['dm'], 'dm')).toBe(true)
    expect(passt('dm', ['dmx'], 'dmx')).toBe(false)
    expect(passt('bus', ['busfahrt'], 'busfahrt')).toBe(false)
  })
  it('ab 4 Zeichen auch als Wortanfang', () => {
    expect(passt('kino', ['kinoabend'], 'kinoabend')).toBe(true)
    expect(passt('kino', ['abendkino'], 'abendkino')).toBe(false)
  })
  it('ab 8 Zeichen auch mitten im Wort, mit 7 nicht', () => {
    expect(passt('supermarkt', ['biosupermarkt'], 'biosupermarkt')).toBe(true)
    expect(passt('getranke', ['lieblingsgetranke'], 'lieblingsgetranke')).toBe(true) // genau 8
    expect(passt('einkauf', ['grosseinkauf'], 'grosseinkauf')).toBe(false) // 7
    expect(passt('wasser', ['mineralwasser'], 'mineralwasser')).toBe(false)
  })
  it('Wortfolgen nur als ganze Wörter', () => {
    expect(passt('deutsche bahn', ['ticket', 'deutsche', 'bahn'], 'ticket deutsche bahn')).toBe(true)
    expect(passt('deutsche bahn', ['deutsche', 'bahnhof'], 'deutsche bahnhof')).toBe(false)
  })
})

describe('Stufe 1: Verlauf', () => {
  it('gleiche Bezeichnung gewinnt vor Stichwörtern', () => {
    const verlauf = verlaufAus([buchung('Rewe', 'Freizeit')], JETZT)
    expect(vorschlagen('Rewe', 'Ausgabe', verlauf, std)).toEqual(vorhanden('Freizeit', 'verlauf'))
  })
  it('Groß-/Kleinschreibung und Umlaute egal', () => {
    const verlauf = verlaufAus([buchung('Bäcker Schmidt', 'Freizeit')], JETZT)
    expect(vorschlagen('  BAECKER schmidt', 'Ausgabe', verlauf, std)).toEqual(vorhanden('Freizeit', 'verlauf'))
  })
  it('ähnlich: Anfang der früheren Bezeichnung („Rew“ → „Rewe“)', () => {
    const verlauf = verlaufAus([buchung('Rewe', 'Freizeit')], JETZT)
    expect(vorschlagen('Rew', 'Ausgabe', verlauf, std)).toEqual(vorhanden('Freizeit', 'verlauf'))
  })
  it('ähnlich: frühere Bezeichnung + Zusatz („Rewe Berlin“ → „Rewe“)', () => {
    const verlauf = verlaufAus([buchung('Rewe', 'Freizeit')], JETZT)
    expect(vorschlagen('Rewe Berlin', 'Ausgabe', verlauf, std)).toEqual(vorhanden('Freizeit', 'verlauf'))
  })
  it('ähnlich: gleiches erstes Wort', () => {
    const verlauf = verlaufAus([buchung('Edeka Hamburg', 'Kleidung')], JETZT)
    expect(vorschlagen('Edeka München', 'Ausgabe', verlauf, std)).toEqual(vorhanden('Kleidung', 'verlauf'))
  })
  it('„Re“ (unter 3 Zeichen) sucht keine ähnlichen', () => {
    const verlauf = verlaufAus([buchung('Rewe', 'Freizeit')], JETZT)
    expect(vorschlagen('Re', 'Ausgabe', verlauf, std)).not.toEqual(vorhanden('Freizeit', 'verlauf'))
  })
  it('neuere Buchungen zählen doppelt', () => {
    const verlauf = verlaufAus(
      [buchung('Laden', 'Kleidung', 'Ausgabe', 300), buchung('Laden', 'Freizeit', 'Ausgabe', 5)],
      JETZT,
    )
    expect(verlauf.get('Ausgabe|laden')).toEqual(new Map([['Kleidung', 1], ['Freizeit', 2]]))
    expect(vorschlagen('Laden', 'Ausgabe', verlauf, std)).toEqual(vorhanden('Freizeit', 'verlauf'))
  })
  it('Gleichstand → alphabetisch erste Kategorie', () => {
    const verlauf = verlaufAus([buchung('Laden', 'Kleidung'), buchung('Laden', 'Abos')], JETZT)
    expect(vorschlagen('Laden', 'Ausgabe', verlauf, std)).toEqual(vorhanden('Abos', 'verlauf'))
  })
  it('„Sonstiges“ und gelöschte Kategorien zählen nicht', () => {
    const verlauf = verlaufAus([buchung('Rewe', 'Sonstiges'), buchung('Rewe', 'Gibtsnichtmehr')], JETZT)
    expect(verlauf.get('Ausgabe|rewe')?.has('Sonstiges')).toBeFalsy()
    expect(vorschlagen('Rewe', 'Ausgabe', verlauf, std)).toEqual(vorhanden('Lebensmittel'))
  })
  it('Verlauf ist nach Typ getrennt', () => {
    const verlauf = verlaufAus([buchung('Oma', 'Geschenk', 'Einnahme')], JETZT)
    expect(vorschlagen('Oma', 'Einnahme', verlauf, std)).toEqual(vorhanden('Geschenk', 'verlauf'))
    expect(vorschlagen('Oma', 'Ausgabe', verlauf, std)).toEqual(neu('Oma', 'tag'))
  })
})

describe('Stufe 2: Kategoriename in der Bezeichnung', () => {
  it('„Miete Dezember“ → Miete', () => expect(v('Miete Dezember')).toEqual(vorhanden('Miete')))
  it('„Gehalt“ (Einnahme) → Gehalt', () => expect(v('Gehalt November', 'Einnahme')).toEqual(vorhanden('Gehalt')))
  it('Name als Wortanfang ab 4 Zeichen („Mietzahlung“ nicht, „Mietenachzahlung“ schon)', () => {
    expect(v('Mietenachzahlung')).toEqual(vorhanden('Miete'))
  })
  it('mehrteiliger Name steckt im Text', () => {
    const k = [...std, kat('Handy & Internet')]
    expect(vorschlagen('Vertrag Handy & Internet', 'Ausgabe', leer, k)).toEqual(vorhanden('Handy & Internet'))
  })
  it('Name mit 3 Zeichen nur als ganzes Wort, mit 2 gar nicht', () => {
    const k = [...std, kat('Uni'), kat('Zz')]
    expect(vorschlagen('Uni Kram', 'Ausgabe', leer, k)).toEqual(vorhanden('Uni'))
    expect(vorschlagen('Zz Zauberer', 'Ausgabe', leer, k)).toEqual(neu('Zauberer', 'tag'))
  })
  it('„Mieteinnahmen“ als Ausgabe → Miete (Wortanfang „miete“ – Swift-Verhalten)', () => {
    expect(v('Mieteinnahmen')).toEqual(vorhanden('Miete'))
  })
  it('Typen getrennt: „Geschenk“ Einnahme → vorhandenes Geschenk, Ausgabe → neues Thema Geschenke', () => {
    expect(v('Geschenk für Oma', 'Einnahme')).toEqual(vorhanden('Geschenk'))
    expect(v('Geschenk für Oma', 'Ausgabe')).toEqual(neu('Geschenke', 'gift'))
  })
})

describe('Stufe 3: Stichwörter', () => {
  it('„Rewe Einkauf“ → Lebensmittel', () => expect(v('Rewe Einkauf')).toEqual(vorhanden('Lebensmittel')))
  it('„Bäckerei Müller“ → Lebensmittel', () => expect(v('Bäckerei Müller')).toEqual(vorhanden('Lebensmittel')))
  it('„Netflix“ → Abos', () => expect(v('Netflix')).toEqual(vorhanden('Abos')))
  it('„Disney+“ → Abos (über „disney“)', () => expect(v('Disney+')).toEqual(vorhanden('Abos')))
  it('„Spotify Premium“ → Abos', () => expect(v('Spotify Premium')).toEqual(vorhanden('Abos')))
  it('„Aral Tanken“ → Transport', () => expect(v('Aral Tanken')).toEqual(vorhanden('Transport')))
  it('„Shell Tankstelle“ → Transport', () => expect(v('Shell Tankstelle')).toEqual(vorhanden('Transport')))
  it('„Deutsche Bahn Ticket“ → Transport', () => expect(v('Deutsche Bahn Ticket')).toEqual(vorhanden('Transport')))
  it('„Apotheke“ → Gesundheit', () => expect(v('Apotheke am Markt')).toEqual(vorhanden('Gesundheit')))
  it('„H&M“ → Kleidung', () => expect(v('H&M')).toEqual(vorhanden('Kleidung')))
  it('„T-Shirt“ → Kleidung (über „shirt“)', () => expect(v('T-Shirt')).toEqual(vorhanden('Kleidung')))
  it('„HUK Coburg“ → Versicherung', () => expect(v('HUK Coburg')).toEqual(vorhanden('Versicherung')))
  it('„Kinoabend“ → Freizeit (Wortanfang)', () => expect(v('Kinoabend')).toEqual(vorhanden('Freizeit')))
  it('„Lohn März“ (Einnahme) → Gehalt', () => expect(v('Lohn März', 'Einnahme')).toEqual(vorhanden('Gehalt')))
  it('„Minijob“ (Einnahme) → Nebenjob', () => expect(v('Minijob', 'Einnahme')).toEqual(vorhanden('Nebenjob')))
  it('„Rückerstattung“ (Einnahme) → Erstattung', () =>
    expect(v('Rückerstattung Amazon', 'Einnahme')).toEqual(vorhanden('Erstattung')))
  it('„Biosupermarkt“ → Lebensmittel (enthält „supermarkt“, ≥ 8)', () =>
    expect(v('Biosupermarkt')).toEqual(vorhanden('Lebensmittel')))
  it('„Lieblingsgetränke“ → Lebensmittel (enthält „getranke“, genau 8)', () =>
    expect(v('Lieblingsgetränke')).toEqual(vorhanden('Lebensmittel')))
  it('„Mineralwasser“ → Lebensmittel, nicht Nebenkosten', () =>
    expect(v('Mineralwasser')).toEqual(vorhanden('Lebensmittel')))
  it('„Großeinkauf“: „einkauf“ (7) zählt nicht mitten im Wort → neue Kategorie', () =>
    expect(v('Großeinkauf')).toEqual(neu('Großeinkauf', 'tag')))
  it('„Busfahrt“: „bus“ (3) zählt nicht als Wortanfang → neue Kategorie mit Bus-Symbol', () =>
    expect(v('Busfahrt')).toEqual(neu('Busfahrt', 'bus')))
  it('erstes Wort zählt mehr: „Kita Gebühr“ → Kinder (nicht Steuern & Gebühren)', () =>
    expect(v('Kita Gebühr')).toEqual(neu('Kinder', 'baby')))
  it('umgekehrt: „Gebühr Kita“ → Steuern & Gebühren', () =>
    expect(v('Gebühr Kita')).toEqual(neu('Steuern & Gebühren', 'landmark')))
  it('beide im ersten Wort → längeres Stichwort: „Sportgetränke“ → Lebensmittel (getranke 8 > sport 5)', () =>
    expect(v('Sportgetränke')).toEqual(vorhanden('Lebensmittel')))
  it('ohne Treffer im ersten Wort gewinnt das längste Stichwort: „Abend Kino Popcorn“ → Freizeit', () =>
    expect(v('Abend Kino Popcorn')).toEqual(vorhanden('Freizeit')))
  it('„super“ ist kein Lebensmittel-Stichwort', () => expect(v('Super')).toEqual(neu('Super', 'tag')))
  it('„blau“ passt nicht zu „blaubeeren“, „Blaubeeren“ schon', () => {
    expect(v('Blau')).toEqual(neu('Blau', 'tag'))
    expect(v('Blaubeeren')).toEqual(vorhanden('Lebensmittel'))
  })
  it('„kart“ passt weder zu „kartbahn“ noch „kartoffeln“', () => {
    expect(v('Kart')).toEqual(neu('Kart', 'tag'))
    expect(v('Kartbahn')).toEqual(vorhanden('Freizeit'))
    expect(v('Kartoffeln')).toEqual(vorhanden('Lebensmittel'))
  })
  it('„dm“ nur als ganzes Wort → neue Kategorie Drogerie', () => {
    expect(v('dm')).toEqual(neu('Drogerie', 'sparkles'))
    expect(v('dmx Kabel')).toEqual(neu('Technik', 'monitor'))
  })
  it('weitere Themen als neue Kategorie', () => {
    expect(v('Amazon Bestellung')).toEqual(neu('Online-Shopping', 'package'))
    expect(v('Ikea')).toEqual(neu('Haushalt', 'sofa'))
    expect(v('Schlüsseldienst Notfall')).toEqual(neu('Haushalt', 'sofa'))
    expect(v('Tierarzt')).toEqual(neu('Haustier', 'paw-print'))
    expect(v('Pizzeria Roma')).toEqual(neu('Restaurant', 'utensils'))
    expect(v('Stromabschlag')).toEqual(neu('Nebenkosten', 'zap'))
    expect(v('Kindergeld', 'Einnahme')).toEqual(neu('Zuschüsse', 'landmark'))
    expect(v('Rente', 'Einnahme')).toEqual(neu('Rente', 'person-standing'))
    expect(v('Vinted', 'Einnahme')).toEqual(neu('Verkauf', 'tag'))
  })
  it('„Miete“ als Einnahme → Mieteinnahmen', () => {
    expect(v('Miete Wohnung 2', 'Einnahme')).toEqual(neu('Mieteinnahmen', 'house'))
    expect(v('Mieteinnahmen', 'Einnahme')).toEqual(neu('Mieteinnahmen', 'house'))
  })
  it('Typ-Trennung: „Guthaben“ / „ETF“', () => {
    expect(v('Guthaben', 'Einnahme')).toEqual(vorhanden('Erstattung'))
    expect(v('Guthaben', 'Ausgabe')).toEqual(neu('Handy & Internet', 'wifi'))
    expect(v('ETF', 'Ausgabe')).toEqual(neu('Sparen', 'piggy-bank'))
    expect(v('ETF', 'Einnahme')).toEqual(neu('Zinsen & Dividenden', 'percent'))
    expect(v('Gehalt', 'Ausgabe')).toEqual(neu('Gehalt', 'tag'))
  })
  it('vorhandene Kategorie unter anderem Namen („Essen gehen“ für Restaurant)', () => {
    const k = [...std, kat('Essen gehen')]
    expect(vorschlagen('Pizzeria Roma', 'Ausgabe', leer, k)).toEqual(vorhanden('Essen gehen'))
  })
  it('vorhandene Kategorie unter anderem Namen („Uni“ für Bildung)', () => {
    const k = [...std, kat('Uni')]
    expect(vorschlagen('Semesterbeitrag', 'Ausgabe', leer, k)).toEqual(vorhanden('Uni'))
  })
})

describe('Stufe 4: neue Kategorie aus der Bezeichnung', () => {
  it('unbekanntes Wort → neue Kategorie, großgeschrieben', () =>
    expect(v('zauberer')).toEqual(neu('Zauberer', 'tag')))
  it('Füllwörter werden übergangen, längstes Wort gewinnt', () =>
    expect(v('Lastschrift an Zauberer')).toEqual(neu('Zauberer', 'tag')))
  it('Swift-Eigenheit: „Überweisung …“ → Transport (Stichwort „uber“ als Wortanfang von „uberweisung“)', () =>
    expect(v('Überweisung an Zauberer')).toEqual(vorhanden('Transport')))
  it('bei gleicher Länge das erste Wort', () => expect(v('Gnom Elfe')).toEqual(neu('Gnom', 'tag')))
  it('nur Füllwörter / Zahlen → kein Vorschlag', () => {
    expect(v('Zahlung Dezember')).toBeNull()
    expect(v('12345')).toBeNull()
  })
  it('zu kurze Bezeichnung → kein Vorschlag', () => {
    expect(v('a')).toBeNull()
    expect(v(' ')).toBeNull()
  })
  it('Symbol aus dem kleinen Katalog', () => {
    expect(v('Klavierstunde')).toEqual(neu('Klavierstunde', 'music'))
    expect(v('Gitarrenunterricht')).toEqual(vorhanden('Freizeit')) // Stichwort „gitarre“ als Wortanfang
    expect(symbolFuer('Schlüsseldienst')).toBe('key-round')
  })
  it('alle Katalog-Symbole gibt es in lucide-react', () => {
    for (const w of ['Schloss', 'Werkstatt', 'Friseur', 'Hund', 'Katze', 'Flug', 'Kuchen', 'Zug', 'xyz'])
      expect(iconExistiert(symbolFuer(w)), w).toBe(true)
  })
  it('neuer Vorschlag bekommt die erste freie Farbe des Typs', () => {
    expect(v('zauberer')).toEqual(expect.objectContaining({ farbe: FARBEN.mint }))
    expect(v('Kindergeld', 'Einnahme')).toEqual(expect.objectContaining({ farbe: FARBEN.blau }))
  })
})

describe('abgelehnte Vorschläge', () => {
  it('Schlüssel ist der Name, Speicherform sortiert', () => {
    expect(ablehnungsSchluessel({ art: 'neu', name: 'Drogerie', symbol: 'sparkles', farbe: '#000000' })).toBe('Drogerie')
    const a = ablehnen(ablehnen(new Set(), 'Zauberer'), 'Drogerie')
    expect(abgelehntAlsListe(a)).toEqual(['Drogerie', 'Zauberer'])
  })
  it('abgelehntes Thema wird nicht wieder vorgeschlagen (und kein Ersatz aus der Bezeichnung)', () => {
    expect(v('dm Markt', 'Ausgabe', new Set(['Drogerie']))).toBeNull()
  })
  it('abgelehnte Kategorie aus der Bezeichnung wird nicht wieder vorgeschlagen', () => {
    expect(v('Zauberer', 'Ausgabe', new Set(['Zauberer']))).toBeNull()
    expect(v('Zauberer', 'Ausgabe', new Set(['Gnom']))).toEqual(neu('Zauberer', 'tag'))
  })
  it('Ablehnung betrifft keine vorhandenen Kategorien', () => {
    expect(v('Netflix', 'Ausgabe', new Set(['Abos']))).toEqual(vorhanden('Abos'))
  })
})

describe('Stichwortsuche (schnell) = Durchlauf mit passt', () => {
  it('findet für viele Texte genau dieselben Stichwörter', async () => {
    const { passendeStichwoerter } = await import('./vorschlag/vorschlagen')
    const { THEMEN, passt } = await import('./vorschlag/themen')
    const { normalisiert, woerterVon } = await import('./vorschlag/hilfen')
    for (const typ of ['Ausgabe', 'Einnahme'] as const) {
      const liste = THEMEN.filter((th) => th.typ === typ).flatMap((th) => th.stichwoerter)
      const texte = new Set<string>()
      for (const s of liste) {
        texte.add(s); texte.add(`x${s}`); texte.add(`${s}hausen`); texte.add(`bio${s}markt`); texte.add(`kauf ${s} berlin`)
        texte.add(s.slice(0, 4)); texte.add(s.slice(1)); texte.add(`${s.slice(0, 5)} ${s.slice(5)}`)
      }
      texte.add('Überweisung Miete Dezember 2026 Wohnung Straße'); texte.add('Kartenzahlung Bäckerei Müller Café & Co')
      for (const roh of texte) {
        const text = normalisiert(roh)
        const woerter = woerterVon(text)
        const erwartet = liste.flatMap((s, i) => (passt(s, woerter, text) ? [i] : []))
        expect(passendeStichwoerter(typ, woerter, text), roh).toEqual(erwartet)
      }
    }
  })
})
