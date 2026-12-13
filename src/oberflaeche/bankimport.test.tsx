// @vitest-environment jsdom
import { act, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DatenAnsicht } from '../ansichten/DatenAnsicht'
import { beispiel } from '../daten/beispiele.test-hilfe'
import { GIROKONTO, kontoVon } from '../daten/modelle'
import { erkennungMerken } from '../logik/bank/erkennung'
import { neuesKonto } from '../logik/konten'
import { neuesWertpapier } from '../logik/depot'
import * as store from '../daten/store'
import { zeigen } from './oberflaeche.test-hilfe'

/** Erfundener Sparkasse-Export (CSV-CAMT, Beträge in Euro) – keine echten Konten */
const KOPF = '"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Glaeubiger ID";"Mandatsreferenz";"Kundenreferenz (End-to-End)";"Sammlerreferenz";"Lastschrift Ursprungsbetrag";"Auslagenersatz Ruecklastschrift";"Beguenstigter/Zahlungspflichtiger";"Kontonummer/IBAN";"BIC (SWIFT-Code)";"Betrag";"Waehrung";"Info";"Kategorie"'
const zeile = (tag: string, text: string, zweck: string, wer: string, iban: string, betrag: string, info = 'Umsatz gebucht') =>
  ['DE00120300000011112222', tag, tag, text, zweck, '', '', 'NOTPROVIDED', '', '', '', wer, iban, 'TESTDEFFXXX', betrag, 'EUR', info, ''].map((x) => `"${x}"`).join(';')
const CSV = [
  KOPF,
  zeile('02.12.26', 'KARTENZAHLUNG', '2026-12-02T10:00:00 Debitk.1 2028-12', 'Testmarkt GmbH//Berlin/DE', 'DE00500000940000000001', '-19,99', 'Umsatz vorgemerkt'),
  zeile('28.11.26', 'LOHN GEHALT', 'Lohn/Gehalt 11/2026', 'Beispiel Software GmbH', 'DE00500000560000000002', '2450,00'),
  zeile('26.11.26', 'KARTENZAHLUNG', '2026-11-26T18:00:00 Debitk.1 2028-12', 'Testmarkt GmbH//Berlin/DE', 'DE00500000940000000001', '-31,20'),
  zeile('20.11.26', 'KARTENZAHLUNG', '2026-11-20T12:00:00 Debitk.1 2028-12', 'Buchladen Beispiel//Potsdam/DE', 'DE00500000940000000003', '-14,50'),
].join('\r\n')

function dateiFeld(container: HTMLElement) {
  return container.querySelector<HTMLInputElement>('input[type="file"][accept^=".csv"]')!
}

describe('Oberfläche: Kontoauszug importieren', () => {
  it('Vorschau, Zeile abwählen, übernehmen – und beim zweiten Import nichts doppelt', async () => {
    const { nutzer, container, gespeichert } = await zeigen(<DatenAnsicht />)
    const datei = () => new File([CSV], 'auszug.csv', { type: 'text/csv' })

    await nutzer.upload(dateiFeld(container), datei())
    expect(await screen.findByText('Kontoauszug')).toBeTruthy()
    expect(screen.getByText(/3 Umsätze gelesen/)).toBeTruthy()
    expect(screen.getByText(/1 vorgemerkte Umsätze ausgelassen/)).toBeTruthy()
    // Kontonummern erscheinen nirgends
    expect(document.body.textContent).not.toContain('DE00500000940000000001')

    // Buchladen abwählen
    const haken = screen.getAllByRole('checkbox', { name: /übernehmen$/ })
    expect(haken).toHaveLength(3)
    const buch = haken.find((h) => /Buch/i.test(h.getAttribute('aria-label') ?? ''))!
    await nutzer.click(buch)
    await nutzer.click(screen.getByRole('button', { name: 'Übernehmen' }))

    expect(await screen.findByText(/Aus dem Kontoauszug übernommen: 2 Buchung\(en\)/)).toBeTruthy()
    const b = await gespeichert()
    expect(b.buchungen.map((x) => [x.typ, x.betrag]).sort()).toEqual([['Ausgabe', 3120], ['Einnahme', 245000]])
    expect(JSON.stringify(b)).not.toContain('DE00500000940000000001')

    // Dieselbe Datei noch einmal: zwei schon vorhanden, nur der abgewählte ist neu
    await nutzer.upload(dateiFeld(container), datei())
    expect(await screen.findByText(/2 schon vorhanden/)).toBeTruthy()
    await nutzer.click(screen.getByRole('button', { name: 'Übernehmen' }))
    await waitFor(async () => expect((await gespeichert()).buchungen).toHaveLength(3))

    // Rückgängig nimmt den zweiten Import zurück
    expect(store.rueckgaengigAngebot()?.text).toBe('Kontoauszug übernommen')
    await act(async () => { expect(await store.rueckgaengigMachen()).toBe(true) })
    expect((await gespeichert()).buchungen).toHaveLength(2)
  })

  it('Überweisung aufs bekannte eigene Tagesgeld wird zur Umbuchung', async () => {
    const tagesgeld = await erkennungMerken({ ...beispiel(1).konten, kennung: 'TG', name: 'Tagesgeld' }, 'DE00120300000099998888')
    const csv = [KOPF, zeile('15.11.26', 'UEBERWEISUNG', 'Dezember', 'Max Beispiel', 'DE00120300000099998888', '-300,00')].join('\r\n')
    const { nutzer, container, gespeichert } = await zeigen(<DatenAnsicht />, { konten: [tagesgeld] })

    await nutzer.upload(dateiFeld(container), new File([csv], 'auszug.csv', { type: 'text/csv' }))
    expect(await screen.findByText(/1 Umbuchung zwischen deinen Konten/)).toBeTruthy()
    await nutzer.click(screen.getByRole('button', { name: 'Übernehmen' }))

    await waitFor(async () => expect((await gespeichert()).buchungen).toHaveLength(1))
    const [b] = (await gespeichert()).buchungen
    expect(b).toMatchObject({ betrag: 30000, typ: 'Ausgabe', gegenkonto: 'TG' })
    expect(kontoVon(b)).toBe(GIROKONTO)
  })

  it('Kauf bei S Broker → Umbuchung ins Depot, Wertpapier erkannt und änderbar', async () => {
    const depot = { ...neuesKonto('depot', 'S Broker Depot'), kennung: 'DS' }
    const etf = { ...neuesWertpapier('DS', 'MSCI World ETF'), kennung: 'ETF', isin: 'IE00B4L5Y983' }
    const aktie = { ...neuesWertpapier('DS', 'Musterfirma AG'), kennung: 'AKTIE' }
    const csv = [KOPF, zeile('03.12.26', 'WERTPAPIERABRECHNUNG', 'Kauf ISIN IE00B4L5Y983 STK 2,5', 'S Broker AG & Co. KG', 'DE00500000940000000009', '-250,00')].join('\r\n')
    const { nutzer, container, gespeichert } = await zeigen(<DatenAnsicht />, { konten: [depot], wertpapiere: [etf, aktie] })

    await nutzer.upload(dateiFeld(container), new File([csv], 'auszug.csv', { type: 'text/csv' }))
    expect(await screen.findByText(/Wertpapierkauf bei S Broker/)).toBeTruthy()
    const wahl = screen.getByLabelText('Wertpapier') as HTMLSelectElement
    expect(wahl.value).toBe('ETF')
    await nutzer.selectOptions(wahl, 'Musterfirma AG')
    await nutzer.click(screen.getByRole('button', { name: 'Übernehmen' }))

    await waitFor(async () => expect((await gespeichert()).buchungen).toHaveLength(1))
    const [b] = (await gespeichert()).buchungen
    expect(b).toMatchObject({ betrag: 25000, typ: 'Ausgabe', gegenkonto: 'DS', wertpapier: 'AKTIE' })
    // Stückzahl galt dem erkannten Wertpapier – nach dem Wechsel fällt sie weg
    expect(b.stueck).toBeUndefined()
  })

  it('neue Kategorie direkt in der Vorschau anlegen – gilt für die Zeile und gleichnamige', async () => {
    const { nutzer, container, gespeichert } = await zeigen(<DatenAnsicht />)
    await nutzer.upload(dateiFeld(container), new File([CSV], 'auszug.csv', { type: 'text/csv' }))
    expect(await screen.findByText('Kontoauszug')).toBeTruthy()

    const buchZeile = screen.getByRole('checkbox', { name: /Buchladen.*übernehmen$/ }).closest('.bank-zeile') as HTMLElement
    await nutzer.selectOptions(within(buchZeile).getByLabelText('Kategorie'), 'Neue Kategorie …')
    await nutzer.type(await screen.findByLabelText('Name der Kategorie'), 'Bücher')
    await nutzer.click(screen.getAllByRole('button', { name: 'Sichern' }).at(-1)!)

    // gleich gespeichert und in der Zeile gewählt
    await waitFor(async () => expect((await gespeichert()).kategorien.some((k) => k.name === 'Bücher' && k.typ === 'Ausgabe')).toBe(true))
    expect((within(buchZeile).getByLabelText('Kategorie') as HTMLSelectElement).value).toBe('Bücher')
    // auch in den anderen Zeilen auswählbar
    const markt = screen.getAllByRole('checkbox', { name: /Testmarkt.*übernehmen$/ })[0].closest('.bank-zeile') as HTMLElement
    expect(within(within(markt).getByLabelText('Kategorie')).getByRole('option', { name: 'Bücher' })).toBeTruthy()
    // einen vorhandenen Namen gibt es nicht doppelt
    await nutzer.selectOptions(within(markt).getByLabelText('Kategorie'), 'Neue Kategorie …')
    await nutzer.type(await screen.findByLabelText('Name der Kategorie'), 'bücher')
    expect(screen.getByText('Diese Kategorie gibt es schon.')).toBeTruthy()
    await nutzer.click(screen.getAllByRole('button', { name: 'Abbrechen' }).at(-1)!)

    await nutzer.click(screen.getByRole('button', { name: 'Übernehmen' }))
    await waitFor(async () => expect((await gespeichert()).buchungen).toHaveLength(3))
    const b = await gespeichert()
    expect(b.buchungen.find((x) => x.betrag === 1450)?.kategorie).toBe('Bücher')
    expect(b.kategorien.filter((k) => k.name === 'Bücher')).toHaveLength(1)
  })
})
