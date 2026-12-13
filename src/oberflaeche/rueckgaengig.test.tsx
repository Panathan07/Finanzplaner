// @vitest-environment jsdom
import { act, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MonatsAnsicht } from '../ansichten/MonatsAnsicht'
import { PlanungsAnsicht } from '../ansichten/PlanungsAnsicht'
import { beispiel } from '../daten/beispiele.test-hilfe'
import type { Buchung } from '../daten/modelle'
import * as store from '../daten/store'
import { RueckgaengigHinweis } from '../komponenten/RueckgaengigHinweis'
import { zeigen } from './oberflaeche.test-hilfe'

const heute = new Date()
const buchung = (nr: number, titel: string): Buchung => ({
  ...beispiel(nr).buchungen, titel, konto: null, datum: new Date(heute.getFullYear(), heute.getMonth(), 1, 12).getTime(),
})

describe('Oberfläche: Rückgängig', () => {
  it('gelöschte Buchung kommt mit „Rückgängig“ zurück', async () => {
    const b = buchung(1, 'Wochenmarkt')
    const { nutzer, gespeichert } = await zeigen(<><MonatsAnsicht /><RueckgaengigHinweis /></>, { buchungen: [b, buchung(2, 'Kino')] })

    await nutzer.click(screen.getByText('Wochenmarkt'))
    await nutzer.click(screen.getByRole('button', { name: 'Buchung löschen' }))
    await nutzer.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Löschen' }))
    await waitFor(async () => expect((await gespeichert()).buchungen).toHaveLength(1))

    const hinweis = await screen.findByRole('status')
    expect(hinweis.textContent).toContain('Buchung gelöscht')
    await nutzer.click(within(hinweis).getByRole('button', { name: 'Rückgängig' }))

    await waitFor(async () => expect((await gespeichert()).buchungen.map((x) => x.kennung).sort()).toEqual([b.kennung, buchung(2, 'Kino').kennung].sort()))
    expect((await gespeichert()).buchungen.find((x) => x.kennung === b.kennung)).toEqual(b)
    expect(await screen.findByText('Wochenmarkt')).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('nach einer weiteren Änderung gibt es kein Rückgängig mehr', async () => {
    const { nutzer } = await zeigen(<><MonatsAnsicht /><RueckgaengigHinweis /></>, { buchungen: [buchung(1, 'Wochenmarkt')] })
    await act(() => store.ausfuehren({ loeschen: { buchungen: [buchung(1, '').kennung] } }, 'Buchung gelöscht'))
    expect(screen.getByRole('status')).toBeTruthy()
    await act(() => store.ausfuehren({ sichern: { buchungen: [buchung(3, 'Neu')] } }))
    expect(screen.queryByRole('status')).toBeNull()
    expect(await store.rueckgaengigMachen()).toBe(false)
    void nutzer
  })

  it('Dauerauftrag samt Buchungen gelöscht und zurückgeholt', async () => {
    const a = { ...beispiel(1).auftraege, titel: 'Miete' }
    const gebucht: Buchung = { ...buchung(1, 'Miete'), dauerauftragID: a.kennung }
    const { nutzer, gespeichert } = await zeigen(<><PlanungsAnsicht /><RueckgaengigHinweis /></>, { auftraege: [a], buchungen: [gebucht] })
    await nutzer.click(screen.getByText('Miete'))
    await nutzer.click(screen.getByRole('button', { name: 'Dauerauftrag löschen' }))
    await nutzer.click(screen.getByRole('button', { name: 'Auch alle eingetragenen Buchungen löschen' }))
    expect(await screen.findByText('Dauerauftrag und Buchungen gelöscht')).toBeTruthy()
    await nutzer.click(screen.getByRole('button', { name: 'Rückgängig' }))
    await waitFor(async () => {
      const g = await gespeichert()
      expect([g.auftraege.length, g.buchungen.length]).toEqual([1, 1])
    })
  })
})
