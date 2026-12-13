// @vitest-environment jsdom
import { act, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DatenAnsicht } from '../ansichten/DatenAnsicht'
import { beispiel } from '../daten/beispiele.test-hilfe'
import { protokollLaden, protokollLeeren } from '../daten/protokoll'
import * as store from '../daten/store'
import { zeigen } from './oberflaeche.test-hilfe'

describe('Oberfläche: Änderungsprotokoll', () => {
  it('Eingabe, Rückgängig und Neuladen erscheinen mit Quelle und Zählung', async () => {
    await protokollLeeren()
    const { nutzer } = await zeigen(<DatenAnsicht />)
    const buchung = { ...beispiel(1).buchungen, titel: 'Wochenmarkt' }
    await act(() => store.ausfuehren({ sichern: { buchungen: [buchung] } }))
    await act(() => store.ausfuehren({ loeschen: { buchungen: [buchung.kennung] } }, 'Buchung gelöscht'))
    await act(() => store.rueckgaengigMachen())
    await waitFor(async () => expect(await protokollLaden()).toHaveLength(3))

    await nutzer.click(screen.getByText('Änderungsprotokoll'))
    expect(await screen.findByText('Rückgängig')).toBeTruthy()
    expect(screen.getAllByText('Eingabe')).toHaveLength(2)
    expect(screen.getAllByText('1 Buchung neu')).toHaveLength(2)   // angelegt und zurückgeholt
    expect(screen.getByText('1 Buchung gelöscht')).toBeTruthy()
    expect(screen.getAllByText('Wochenmarkt').length).toBeGreaterThan(0)

    await nutzer.click(screen.getByRole('button', { name: 'Protokoll leeren' }))
    await nutzer.click(screen.getByRole('button', { name: 'Leeren' }))
    expect(await screen.findByText('Noch keine Änderungen')).toBeTruthy()
    expect(await protokollLaden()).toEqual([])
  })
})
