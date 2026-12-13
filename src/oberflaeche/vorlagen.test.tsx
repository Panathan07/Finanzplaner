// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MonatsAnsicht } from '../ansichten/MonatsAnsicht'
import { beispiel } from '../daten/beispiele.test-hilfe'
import type { Konto, Vorlage } from '../daten/modelle'
import { zeigen } from './oberflaeche.test-hilfe'

const TAGESGELD: Konto = { ...beispiel(1).konten, kennung: 'TG', name: 'Tagesgeld' }

function vorlage(teil: Partial<Vorlage>): Vorlage {
  return {
    kennung: `V-${teil.name}`, name: 'Bäcker', titel: '', betrag: null, typ: 'Ausgabe', kategorie: 'Lebensmittel',
    notiz: '', wiederkehrend: false, nutzungen: 0, erstelltAm: 0, ...teil,
  }
}

const kachel = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) })

describe('Oberfläche: Vorlagen', () => {
  it('Umbuchung als Vorlage speichern (mit der Buchung) und wieder verwenden', async () => {
    const { nutzer, gespeichert } = await zeigen(<MonatsAnsicht />, { konten: [TAGESGELD] })
    await nutzer.click(screen.getByRole('button', { name: 'Neue Buchung' }))
    await nutzer.click(screen.getByRole('radio', { name: 'Umbuchung' }))
    await nutzer.type(screen.getByLabelText('Betrag'), '200')
    await nutzer.click(screen.getByRole('switch', { name: 'Als Vorlage speichern' }))
    expect(screen.getByText(/als neue Vorlage „Girokonto → Tagesgeld“/)).toBeTruthy()
    expect((await gespeichert()).vorlagen).toHaveLength(0)   // erst beim Sichern

    await nutzer.click(screen.getByRole('button', { name: 'Sichern' }))
    await waitFor(async () => expect((await gespeichert()).vorlagen).toHaveLength(1))
    const [v] = (await gespeichert()).vorlagen
    expect(v).toMatchObject({ name: 'Girokonto → Tagesgeld', betrag: 20000, typ: 'Ausgabe', kategorie: 'Umbuchung', konto: null, gegenkonto: 'TG' })
    expect((await gespeichert()).buchungen).toHaveLength(1)

    // Nächste Buchung: Kachel zeigt Betrag und Konten, ein Tipp stellt die Umbuchung ein
    await nutzer.click(screen.getByRole('button', { name: 'Neue Buchung' }))
    const k = kachel('Girokonto → Tagesgeld')
    expect(within(k).getByText('200,00 €')).toBeTruthy()
    await nutzer.click(k)
    expect(k.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('radio', { name: 'Umbuchung' }).getAttribute('aria-checked')).toBe('true')
    expect((screen.getByLabelText('Nach Konto') as HTMLSelectElement).value).toBe('TG')
    expect((screen.getByLabelText('Betrag') as HTMLInputElement).value).toBe('200')

    // Betrag ändern und wieder „Als Vorlage speichern“ → die gewählte Vorlage wird aktualisiert, keine zweite
    await nutzer.clear(screen.getByLabelText('Betrag'))
    await nutzer.type(screen.getByLabelText('Betrag'), '250')
    await nutzer.click(screen.getByRole('switch', { name: 'Als Vorlage speichern' }))
    expect(screen.getByText(/Aktualisiert beim Sichern die Vorlage „Girokonto → Tagesgeld“/)).toBeTruthy()
    await nutzer.click(screen.getByRole('button', { name: 'Sichern' }))
    await waitFor(async () => expect((await gespeichert()).buchungen).toHaveLength(2))
    const b = await gespeichert()
    expect(b.buchungen.every((x) => x.gegenkonto === 'TG')).toBe(true)
    expect(b.vorlagen).toHaveLength(1)
    expect(b.vorlagen[0]).toMatchObject({ betrag: 25000, nutzungen: 1, gegenkonto: 'TG' })
  })

  it('aus dem Vorlagen-Menü: mit Konto sofort eingetragen, mit fehlendem Konto erst das Formular', async () => {
    const sparen = vorlage({ name: 'Sparrate', betrag: 15000, kategorie: 'Umbuchung', gegenkonto: 'TG' })
    const weg = vorlage({ name: 'Altes Konto', betrag: 5000, kategorie: 'Umbuchung', gegenkonto: 'GELOESCHT' })
    const { nutzer, gespeichert } = await zeigen(<MonatsAnsicht />, { konten: [TAGESGELD], vorlagen: [sparen, weg] })

    await nutzer.click(screen.getByRole('button', { name: 'Vorlagen' }))
    await nutzer.click(await screen.findByText(/^Sparrate · 150,00/))
    await waitFor(async () => expect((await gespeichert()).buchungen).toHaveLength(1))
    expect((await gespeichert()).buchungen[0]).toMatchObject({ betrag: 15000, kategorie: 'Umbuchung', gegenkonto: 'TG' })

    await nutzer.click(screen.getByRole('button', { name: 'Vorlagen' }))
    await nutzer.click(await screen.findByText(/^Altes Konto · 50,00/))
    expect(await screen.findByRole('button', { name: 'Sichern' })).toBeTruthy()   // Formular statt Buchung
    expect((await gespeichert()).buchungen).toHaveLength(1)
    expect(screen.getByRole('radio', { name: 'Umbuchung' }).getAttribute('aria-checked')).toBe('true')
  })

  it('viele Vorlagen: erst die meistgenutzten, „Alle … Vorlagen“ klappt auf', async () => {
    const namen = ['A', 'B', 'C', 'D', 'E', 'F']
    const vorlagen = namen.map((n, i) => vorlage({ name: `Vorlage ${n}`, nutzungen: 10 - i, betrag: 100 * (i + 1) }))
    const { nutzer } = await zeigen(<MonatsAnsicht />, { vorlagen })
    await nutzer.click(screen.getByRole('button', { name: 'Neue Buchung' }))
    expect(kachel('Vorlage A')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Vorlage E/ })).toBeNull()
    await nutzer.click(screen.getByRole('button', { name: /Alle 6 Vorlagen/ }))
    expect(kachel('Vorlage F')).toBeTruthy()
    await nutzer.click(kachel('Vorlage F'))
    await nutzer.click(screen.getByRole('button', { name: /Weniger anzeigen/ }))
    // die gewählte bleibt sichtbar, auch wenn sie nicht zu den meistgenutzten gehört
    expect(kachel('Vorlage F').getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByRole('button', { name: /^Vorlage D/ })).toBeNull()
  })
})
