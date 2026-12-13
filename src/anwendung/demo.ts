/**
 * Erfundene Daten für den Demo-Modus (`?demo`): gut ein Jahr Girokonto, Tagesgeld und Depot.
 * Daueraufträge starten vor 13 Monaten – ihre Buchungen trägt beim Start der normale Planer ein.
 * Alles ist erfunden und immer gleich (fester Zufall), keine echten Namen, Konten oder Nummern.
 */
import { UMBUCHUNG, type Bestand, type Bewertung, type Buchung, type Dauerauftrag, type Konto, type Vorlage, type Wertpapier, type Zeitpunkt } from '../daten/modelle'
import { tagesAnfang } from '../logik/datum'
import { standardKategorien } from '../logik/kategorien'
import { neuesKonto } from '../logik/konten'

const TAGESGELD = 'DEMO-TAGESGELD'
const DEPOT = 'DEMO-DEPOT'
const ETF = 'DEMO-ETF'

/** Fester Zufall: jeder Demo-Bestand sieht gleich aus */
function zufall(saat: number) {
  let s = saat
  return (von: number, bis: number) => {
    s = (s * 1103515245 + 12345) % 2 ** 31
    return von + (s % (bis - von + 1))
  }
}

export function demoBestand(jetzt: Zeitpunkt = Date.now()): Bestand {
  const heute = new Date(jetzt)
  const tag = (monate: number, t: number, stunde = 12) => new Date(heute.getFullYear(), heute.getMonth() - monate, t, stunde).getTime()
  const beginn = tagesAnfang(tag(13, 1))
  const z = zufall(42)

  const konten: Konto[] = [
    { ...neuesKonto('giro', undefined, beginn), startSaldo: 120_000, startDatum: beginn },
    { ...neuesKonto('tagesgeld', 'Tagesgeld', beginn), kennung: TAGESGELD, startSaldo: 250_000, startDatum: beginn, zinssatz: 250, ziel: { betrag: 1_000_000, datum: null } },
    { ...neuesKonto('depot', 'Depot', beginn), kennung: DEPOT, startDatum: beginn },
  ]
  const wertpapiere: Wertpapier[] = [{
    kennung: ETF, depot: DEPOT, name: 'Welt-ETF (Demo)', isin: null, wkn: null, art: 'etf', waehrung: 'EUR', farbe: '#AF52DE',
    archiviert: false, erstelltAm: beginn,
  }]

  const auftrag = (kennung: string, titel: string, betrag: number, kategorie: string, tagImMonat: number, extra: Partial<Dauerauftrag> = {}): Dauerauftrag => ({
    kennung: `DEMO-A-${kennung}`, titel, betrag, typ: 'Ausgabe', kategorie, notiz: '', start: tagesAnfang(tag(13, tagImMonat)),
    intervall: 1, einheit: 'monate', endeArt: 'nie', ende: 0, anzahl: 0, pausiert: false, gebuchtBis: null, erstelltAm: beginn, ...extra,
  })
  const auftraege: Dauerauftrag[] = [
    auftrag('GEHALT', 'Gehalt', 245_000, 'Gehalt', 1, { typ: 'Einnahme' }),
    auftrag('MIETE', 'Miete', 78_000, 'Miete', 3),
    auftrag('SPAREN', 'Sparrate', 20_000, UMBUCHUNG, 4, { gegenkonto: TAGESGELD }),
    auftrag('ETF', 'ETF-Sparplan', 15_000, UMBUCHUNG, 5, { gegenkonto: DEPOT, wertpapier: ETF }),
    auftrag('STREAMING', 'Streaming', 1_299, 'Abos', 15),
    auftrag('HANDY', 'Handyvertrag', 1_999, 'Abos', 20),
    auftrag('HAFTPFLICHT', 'Haftpflicht', 6_500, 'Versicherung', 10, { intervall: 3 }),
  ]

  // Alltag: Einkäufe, Fahrten, Freizeit – jede Woche ein paar Buchungen
  const buchungen: Buchung[] = []
  const buchen = (datum: number, titel: string, betrag: number, kategorie: string) => {
    if (datum > jetzt) return
    buchungen.push({
      kennung: `DEMO-B-${buchungen.length + 1}`, titel, betrag, datum, typ: 'Ausgabe', kategorie, notiz: '',
      wiederkehrend: false, dauerauftragID: null, konto: null,
    })
  }
  for (let t = beginn; t <= jetzt; t += 7 * 86_400_000) {
    const woche = new Date(t)
    const am = (plus: number) => new Date(woche.getFullYear(), woche.getMonth(), woche.getDate() + plus, z(9, 19)).getTime()
    buchen(am(1), 'Supermarkt', z(2_500, 8_500), 'Lebensmittel')
    buchen(am(4), z(0, 1) ? 'Wochenmarkt' : 'Bäcker', z(400, 2_500), 'Lebensmittel')
    if (z(0, 1)) buchen(am(2), z(0, 1) ? 'Tanken' : 'Bahnticket', z(1_500, 6_500), 'Transport')
    if (z(0, 2) > 0) buchen(am(5), ['Kino', 'Restaurant', 'Konzert', 'Café'][z(0, 3)], z(800, 4_500), 'Freizeit')
    if (z(0, 5) === 0) buchen(am(3), 'Kleidung', z(2_000, 9_000), 'Kleidung')
    if (z(0, 9) === 0) buchen(am(6), 'Apotheke', z(500, 3_000), 'Gesundheit')
  }

  // Depot: am Monatsende den Wert „aus dem Broker“ – eingezahlt plus etwas Wertentwicklung
  const bewertungen: Bewertung[] = []
  for (let m = 12; m >= 0; m--) {
    const datum = tagesAnfang(tag(m, 28))
    if (datum > jetzt) continue
    const eingezahlt = (13 - m) * 15_000
    const wert = Math.round(eingezahlt * (1 + (13 - m) * 0.006 + z(-20, 30) / 1000))
    bewertungen.push({ kennung: `${ETF}|${datum}`, wertpapier: ETF, datum, wert, stueck: null, kurs: null, quelle: 'hand' })
  }

  const vorlagen: Vorlage[] = [
    { kennung: 'DEMO-V-1', name: 'Bäcker', titel: 'Bäcker', betrag: 450, typ: 'Ausgabe', kategorie: 'Lebensmittel', notiz: '', wiederkehrend: false, nutzungen: 12, erstelltAm: beginn },
    { kennung: 'DEMO-V-2', name: 'Mittagessen', titel: 'Mittagessen', betrag: null, typ: 'Ausgabe', kategorie: 'Lebensmittel', notiz: '', wiederkehrend: false, nutzungen: 5, erstelltAm: beginn },
    { kennung: 'DEMO-V-3', name: 'Extra sparen', titel: 'Extra sparen', betrag: 10000, typ: 'Ausgabe', kategorie: UMBUCHUNG, notiz: '', wiederkehrend: false, nutzungen: 3, erstelltAm: beginn, gegenkonto: TAGESGELD },
    { kennung: 'DEMO-V-4', name: 'ETF nachkaufen', titel: 'ETF-Kauf', betrag: null, typ: 'Ausgabe', kategorie: UMBUCHUNG, notiz: '', wiederkehrend: false, nutzungen: 1, erstelltAm: beginn, gegenkonto: DEPOT, wertpapier: ETF },
    { kennung: 'DEMO-V-5', name: 'Tanken', titel: 'Tankstelle', betrag: null, typ: 'Ausgabe', kategorie: 'Transport', notiz: '', wiederkehrend: false, nutzungen: 2, erstelltAm: beginn },
  ]

  return { buchungen, auftraege, vorlagen, kategorien: standardKategorien(), konten, wertpapiere, bewertungen }
}

