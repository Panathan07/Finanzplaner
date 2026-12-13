// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PlanungsAnsicht } from '../ansichten/PlanungsAnsicht'
import { beispiel } from '../daten/beispiele.test-hilfe'
import type { Buchung, Dauerauftrag } from '../daten/modelle'
import { isoTag, tagesAnfang } from '../logik/datum'
import { zeigen } from './oberflaeche.test-hilfe'

/** Tagesanfang `n` Tage vor heute (lokale Zeit, sommerzeitfest) */
function vorTagen(n: number) {
  const d = new Date()
  return tagesAnfang(new Date(d.getFullYear(), d.getMonth(), d.getDate() - n).getTime())
}

/** Wöchentlicher Auftrag seit drei Wochen, Termine bis heute eingetragen */
function laufenderAuftrag(): { auftrag: Dauerauftrag; buchungen: Buchung[] } {
  const auftrag: Dauerauftrag = {
    ...beispiel(1).auftraege, kennung: 'A1', titel: 'Putzhilfe', betrag: 4000, kategorie: 'Sonstiges',
    start: vorTagen(21), intervall: 1, einheit: 'wochen', gebuchtBis: vorTagen(0),
  }
  const buchungen = [21, 14, 7, 0].map((n, i): Buchung => ({
    ...beispiel(1).buchungen, kennung: `B${i}`, titel: 'Putzhilfe', betrag: 4000, kategorie: 'Sonstiges', konto: null,
    datum: vorTagen(n), dauerauftragID: 'A1', wiederkehrend: true,
  }))
  return { auftrag, buchungen }
}

async function neuerAuftrag(nachbuchen: boolean) {
  const z = await zeigen(<PlanungsAnsicht />)
  expect(screen.getByText('Noch keine Daueraufträge')).toBeTruthy()
  await z.nutzer.click(screen.getByRole('button', { name: 'Neuer Dauerauftrag' }))
  await z.nutzer.type(screen.getByLabelText('Betrag'), '15')
  await z.nutzer.type(screen.getByLabelText('Bezeichnung'), 'Zeitung')
  await z.nutzer.selectOptions(screen.getByLabelText('Wiederholen'), 'woechentlich')
  fireEvent.change(screen.getByLabelText('Erster Termin'), { target: { value: isoTag(vorTagen(21)) } })
  expect(screen.getByText('3 Termine vor heute werden sofort als Buchung eingetragen.')).toBeTruthy()
  if (!nachbuchen) {
    await z.nutzer.click(screen.getByRole('switch', { name: 'Vergangene Termine eintragen' }))
    expect(screen.getByText('Termine vor heute werden übersprungen.')).toBeTruthy()
  }
  await z.nutzer.click(screen.getByRole('button', { name: 'Sichern' }))
  await waitFor(async () => expect((await z.gespeichert()).auftraege).toHaveLength(1))
  return z
}

describe('Oberfläche: Planung', () => {
  it('neuer Dauerauftrag mit vergangenen Terminen trägt sie ein', async () => {
    const { gespeichert } = await neuerAuftrag(true)
    const b = await gespeichert()
    expect(b.auftraege[0]).toMatchObject({ titel: 'Zeitung', betrag: 1500, intervall: 1, einheit: 'wochen', start: vorTagen(21) })
    expect(b.buchungen.map((x) => x.datum).sort()).toEqual([21, 14, 7, 0].map(vorTagen))
    // Liste und Monatssumme (wöchentlich 15 € ≈ 65 € im Monat) erscheinen
    expect(await screen.findByText('Zeitung')).toBeTruthy()
    expect(screen.getByText('Pro Monat (umgerechnet)')).toBeTruthy()
  })

  it('ohne „Vergangene Termine eintragen“ nur der heutige Termin', async () => {
    const { gespeichert } = await neuerAuftrag(false)
    expect((await gespeichert()).buchungen.map((x) => x.datum)).toEqual([vorTagen(0)])
  })

  it('Pausieren und Fortsetzen über das Menü', async () => {
    const { auftrag, buchungen } = laufenderAuftrag()
    const { nutzer, gespeichert } = await zeigen(<PlanungsAnsicht />, { auftraege: [auftrag], buchungen })

    fireEvent.contextMenu(screen.getByText('Putzhilfe').closest('button')!)
    await nutzer.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Pausieren' }))
    await waitFor(async () => expect((await gespeichert()).auftraege[0].pausiert).toBe(true))
    expect(await screen.findByLabelText('Pausiert')).toBeTruthy()

    fireEvent.contextMenu(screen.getByText('Putzhilfe').closest('button')!)
    await nutzer.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Fortsetzen' }))
    await waitFor(async () => expect((await gespeichert()).auftraege[0].pausiert).toBe(false))
    // Nichts doppelt eingetragen
    expect((await gespeichert()).buchungen).toHaveLength(4)
  })

  it('Betrag ändern – auf Wunsch auch für bisherige Buchungen', async () => {
    const { auftrag, buchungen } = laufenderAuftrag()
    const { nutzer, gespeichert } = await zeigen(<PlanungsAnsicht />, { auftraege: [auftrag], buchungen })

    await nutzer.click(screen.getByText('Putzhilfe'))
    const betrag = screen.getByLabelText('Betrag')
    await nutzer.clear(betrag)
    await nutzer.type(betrag, '45')
    expect(screen.getByText(/Die Änderung gilt nur für künftige Termine/)).toBeTruthy()
    await nutzer.click(screen.getByRole('switch', { name: 'Auch bisherige Buchungen ändern' }))
    expect(screen.getByText(/4 bereits eingetragene Buchungen werden mit geändert/)).toBeTruthy()
    await nutzer.click(screen.getByRole('button', { name: 'Sichern' }))

    await waitFor(async () => expect((await gespeichert()).auftraege[0].betrag).toBe(4500))
    expect((await gespeichert()).buchungen.map((x) => x.betrag)).toEqual([4500, 4500, 4500, 4500])
  })

  it('Löschen mit allen eingetragenen Buchungen', async () => {
    const { auftrag, buchungen } = laufenderAuftrag()
    const andere: Buchung = { ...beispiel(2).buchungen, konto: null }
    const { nutzer, gespeichert } = await zeigen(<PlanungsAnsicht />, { auftraege: [auftrag], buchungen: [...buchungen, andere] })

    await nutzer.click(screen.getByText('Putzhilfe'))
    await nutzer.click(screen.getByRole('button', { name: 'Dauerauftrag löschen' }))
    await nutzer.click(screen.getByRole('button', { name: 'Auch alle eingetragenen Buchungen löschen' }))

    await waitFor(async () => expect((await gespeichert()).auftraege).toHaveLength(0))
    expect((await gespeichert()).buchungen.map((x) => x.kennung)).toEqual([andere.kennung])
    expect(await screen.findByText('Noch keine Daueraufträge')).toBeTruthy()
  })
})
