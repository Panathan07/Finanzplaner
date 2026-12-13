// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MonatsAnsicht } from '../ansichten/MonatsAnsicht'
import { beispiel } from '../daten/beispiele.test-hilfe'
import { GIROKONTO, kontoVon, type Konto } from '../daten/modelle'
import { isoTag } from '../logik/datum'
import { zeigen } from './oberflaeche.test-hilfe'

const TAGESGELD: Konto = { ...beispiel(1).konten, kennung: 'TG', name: 'Tagesgeld' }

/** Erster Tag des Monats, `zurueck` Monate vor heute (lokale Zeit) */
function monatsErster(zurueck: number) {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth() - zurueck, 1).getTime()
}

describe('Oberfläche: Buchung', () => {
  it('neue Ausgabe anlegen – erscheint im Monat und ist gespeichert', async () => {
    const { nutzer, gespeichert } = await zeigen(<MonatsAnsicht />)
    await nutzer.click(screen.getByRole('button', { name: 'Neue Buchung' }))
    await nutzer.type(screen.getByLabelText('Betrag'), '12,34')
    await nutzer.type(screen.getByLabelText('Bezeichnung'), 'Wochenmarkt')
    await nutzer.click(screen.getByRole('button', { name: 'Sichern' }))

    await waitFor(async () => expect((await gespeichert()).buchungen).toHaveLength(1))
    const [b] = (await gespeichert()).buchungen
    expect(b).toMatchObject({ titel: 'Wochenmarkt', betrag: 1234, typ: 'Ausgabe' })
    expect(await screen.findByText('Wochenmarkt')).toBeTruthy()
  })

  it('ohne Betrag lässt sich nicht sichern', async () => {
    const { nutzer } = await zeigen(<MonatsAnsicht />)
    await nutzer.click(screen.getByRole('button', { name: 'Neue Buchung' }))
    await nutzer.type(screen.getByLabelText('Bezeichnung'), 'Nichts')
    expect((screen.getByRole('button', { name: 'Sichern' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('Umbuchung Girokonto → Tagesgeld', async () => {
    const { nutzer, gespeichert } = await zeigen(<MonatsAnsicht />, { konten: [TAGESGELD] })
    await nutzer.click(screen.getByRole('button', { name: 'Neue Buchung' }))
    await nutzer.click(screen.getByRole('radio', { name: 'Umbuchung' }))
    expect((screen.getByLabelText('Von Konto') as HTMLSelectElement).value).toBe(GIROKONTO)
    expect((screen.getByLabelText('Nach Konto') as HTMLSelectElement).value).toBe('TG')
    await nutzer.type(screen.getByLabelText('Betrag'), '200')
    await nutzer.click(screen.getByRole('button', { name: 'Sichern' }))

    await waitFor(async () => expect((await gespeichert()).buchungen).toHaveLength(1))
    const [b] = (await gespeichert()).buchungen
    expect(b).toMatchObject({ betrag: 20000, typ: 'Ausgabe', gegenkonto: 'TG' })
    expect(kontoVon(b)).toBe(GIROKONTO) // Girokonto wird als null gespeichert
  })

  it('monatliche Wiederholung ab vor drei Monaten – Dauerauftrag und nachgetragene Termine', async () => {
    const { nutzer, gespeichert } = await zeigen(<MonatsAnsicht />)
    await nutzer.click(screen.getByRole('button', { name: 'Neue Buchung' }))
    await nutzer.type(screen.getByLabelText('Betrag'), '9,99')
    await nutzer.type(screen.getByLabelText('Bezeichnung'), 'Streaming')
    fireEvent.change(screen.getByLabelText('Datum'), { target: { value: isoTag(monatsErster(3)) } })
    await nutzer.selectOptions(screen.getByLabelText('Wiederholen'), 'monatlich')
    expect(screen.getByText(/Es wird ein Dauerauftrag angelegt/)).toBeTruthy()
    await nutzer.click(screen.getByRole('button', { name: 'Sichern' }))

    await waitFor(async () => expect((await gespeichert()).auftraege).toHaveLength(1))
    const b = await gespeichert()
    const [a] = b.auftraege
    expect(a).toMatchObject({ titel: 'Streaming', betrag: 999, intervall: 1, einheit: 'monate', start: monatsErster(3) })
    const termine = b.buchungen.filter((x) => x.dauerauftragID === a.kennung).map((x) => x.datum).sort((x, y) => x - y)
    expect(termine.map(isoTag)).toEqual([3, 2, 1, 0].map((m) => isoTag(monatsErster(m))))
    expect(a.gebuchtBis).toBe(termine[termine.length - 1])
  })
})
