// @vitest-environment jsdom
import { act, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { WertEintragen } from '../ansichten/vermoegen/WertEintragen'
import { beispiel } from '../daten/beispiele.test-hilfe'
import { useTeile } from '../daten/DatenKontext'
import type { Konto } from '../daten/modelle'
import * as store from '../daten/store'
import { tagesAnfang } from '../logik/datum'
import { zeigen } from './oberflaeche.test-hilfe'

const DEPOT: Konto = { ...beispiel(1).konten, kennung: 'D', name: 'Depot', art: 'depot', zinssatz: null }
const ETF = { ...beispiel(1).wertpapiere, kennung: 'W', depot: 'D', name: 'Welt-ETF' }

describe('Oberfläche: Vermögen', () => {
  it('Wert eintragen speichert eine Bewertung von heute', async () => {
    let geschlossen = false
    const { nutzer, gespeichert } = await zeigen(
      <WertEintragen depot={DEPOT} schliessen={() => { geschlossen = true }} />,
      { konten: [DEPOT], wertpapiere: [ETF] },
    )
    await nutzer.type(screen.getByLabelText('Wert Welt-ETF'), '1234,56')
    await nutzer.type(screen.getByLabelText('Stück Welt-ETF'), '12,5')
    await nutzer.click(screen.getByRole('button', { name: 'Sichern' }))

    expect(geschlossen).toBe(true)
    await waitFor(async () => expect((await gespeichert()).bewertungen).toHaveLength(1))
    const [bw] = (await gespeichert()).bewertungen
    expect(bw).toMatchObject({ wertpapier: 'W', wert: 123456, datum: tagesAnfang(Date.now()), quelle: 'hand' })
    expect(bw.stueck).not.toBeNull()
  })

  it('ungültiger Wert: Hinweis und kein Sichern', async () => {
    const { nutzer } = await zeigen(<WertEintragen depot={DEPOT} schliessen={() => undefined} />, { konten: [DEPOT], wertpapiere: [ETF] })
    await nutzer.type(screen.getByLabelText('Stück Welt-ETF'), '1,2,3')
    expect(screen.getByText('Bitte eine gültige Zahl eingeben.')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Sichern' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('useTeile', () => {
  it('rendert nur neu, wenn sich eine der gewählten Arten ändert', async () => {
    let renders = 0
    function Konten() {
      const { konten } = useTeile('konten')
      renders++
      return <span>{`${konten.length} Konten`}</span>
    }
    await zeigen(<Konten />)
    expect(screen.getByText('0 Konten')).toBeTruthy()
    const vorher = renders

    // Buchung ändert sich → Konten-Ansicht bleibt stehen
    await act(() => store.ausfuehren({ sichern: { buchungen: [beispiel(1).buchungen] } }))
    expect(renders).toBe(vorher)

    // Konto kommt dazu → genau ein neues Rendern
    await act(() => store.ausfuehren({ sichern: { konten: [DEPOT] } }))
    expect(screen.getByText('1 Konten')).toBeTruthy()
    expect(renders).toBe(vorher + 1)
  })
})
