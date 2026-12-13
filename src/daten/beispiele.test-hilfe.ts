/** Erfundene Beispiel-Einträge – je Datenart einer (für Tests; neue Art ohne Beispiel = Typfehler) */
import type { Art, Eintrag } from './arten'
import type { Bestand } from './modelle'

export function beispiel(nr = 1): { [A in Art]: Eintrag<A> } {
  const k = (s: string) => `${s}-${nr}`
  return {
    buchungen: {
      kennung: k('B'), titel: `Einkauf ${nr}`, betrag: 1234 * nr, datum: 1_780_000_000_000, typ: 'Ausgabe', kategorie: 'Lebensmittel',
      notiz: '', wiederkehrend: false, dauerauftragID: null, konto: k('K'),
    },
    auftraege: {
      kennung: k('A'), titel: `Miete ${nr}`, betrag: 50000, typ: 'Ausgabe', kategorie: 'Miete', notiz: '', start: 1_780_000_000_000,
      intervall: 1, einheit: 'monate', endeArt: 'nie', ende: 0, anzahl: 0, pausiert: false, gebuchtBis: null, erstelltAm: 0,
    },
    vorlagen: {
      kennung: k('V'), name: 'Bäcker', titel: 'Bäcker', betrag: 450, typ: 'Ausgabe', kategorie: 'Lebensmittel', notiz: '',
      wiederkehrend: false, nutzungen: nr, erstelltAm: 0,
    },
    kategorien: { id: k('KAT'), name: `Kategorie ${nr}`, typ: 'Ausgabe', symbol: 'tag', farbe: '#007AFF' },
    konten: {
      kennung: k('K'), name: 'Tagesgeld', art: 'tagesgeld', startSaldo: 100000, startDatum: 0, erkennung: [], zinssatz: 250,
      ziel: null, farbe: '#34C759', archiviert: false, erstelltAm: 0,
    },
    wertpapiere: {
      kennung: k('W'), depot: k('K'), name: 'Welt-ETF', isin: null, wkn: null, art: 'etf', waehrung: 'EUR', farbe: '#AF52DE',
      archiviert: false, erstelltAm: 0,
    },
    bewertungen: { kennung: `${k('W')}|0`, wertpapier: k('W'), datum: 0, wert: 250000, stueck: 2_500_000, kurs: null, quelle: 'hand' },
  }
}

/** Bestand mit je einem Eintrag jeder Art */
export function beispielBestand(nr = 1): Bestand {
  const e = beispiel(nr)
  const b = {} as Record<string, unknown[]>
  for (const [art, eintrag] of Object.entries(e)) b[art] = [eintrag]
  return b as unknown as Bestand
}
