// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SyncAnsicht } from '../ansichten/sync/SyncAnsicht'
import { beispiel } from '../daten/beispiele.test-hilfe'
import { leererBestand } from '../daten/arten'
import * as speicher from '../daten/speicher'
import * as store from '../daten/store'
import { ausschalten, einschalten, kontoLesen } from '../sync/sync'
import { zeigen } from './oberflaeche.test-hilfe'

// MARK: Nachgebautes GitHub (kein Netz; Repository und Token sind erfunden)

const REPO = 'ich/daten'
const TOKEN = `github_pat_${'x'.repeat(30)}`
const PASSPHRASE = 'Testpassphrase 123'

let server: { privat: boolean; schreiben: boolean; datei: { text: string; sha: string } | null; nr: number }

function antwort(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

async function fetchNachbau(url: string, init: RequestInit = {}): Promise<Response> {
  const pfad = new URL(url).pathname
  if (pfad === `/repos/${REPO}`) return antwort(200, { private: server.privat, permissions: { push: server.schreiben } })
  if (pfad !== `/repos/${REPO}/contents/daten.enc`) return antwort(404, {})
  if ((init.method ?? 'GET') === 'GET') {
    if (!server.datei) return antwort(404, {})
    const bytes = new TextEncoder().encode(server.datei.text)
    return antwort(200, { sha: server.datei.sha, encoding: 'base64', size: bytes.length, content: Buffer.from(bytes).toString('base64') })
  }
  const body = JSON.parse(init.body as string) as { content: string; sha?: string }
  if ((server.datei?.sha ?? undefined) !== body.sha) return antwort(409, {})
  const sha = `sha-${++server.nr}`
  server.datei = { text: Buffer.from(body.content, 'base64').toString('utf8'), sha }
  return antwort(200, { content: { sha } })
}

beforeEach(() => {
  server = { privat: true, schreiben: true, datei: null, nr: 0 }
  vi.stubGlobal('fetch', vi.fn(fetchNachbau))
})

afterEach(async () => {
  await ausschalten()
})

async function verbinden(nutzer: Awaited<ReturnType<typeof zeigen>>['nutzer']) {
  await nutzer.type(screen.getByLabelText('Repository'), REPO)
  await nutzer.type(screen.getByLabelText('Token'), TOKEN)
  await nutzer.click(screen.getByRole('button', { name: 'Verbindung testen' }))
}

describe('Oberfläche: Synchronisierung', () => {
  it('erstes Gerät: testen, Passphrase zweimal, einschalten – hochgeladen und verschlüsselt', async () => {
    const { nutzer } = await zeigen(<SyncAnsicht zurueck={() => undefined} />, { buchungen: [beispiel(1).buchungen] })
    expect((screen.getByRole('button', { name: 'Verbindung testen' }) as HTMLButtonElement).disabled).toBe(true)

    await verbinden(nutzer)
    expect(await screen.findByText('Repository ist privat')).toBeTruthy()
    expect(screen.getByText(/Noch keine Daten im Repository/)).toBeTruthy()

    const einschaltenKnopf = () => screen.getByRole('button', { name: 'Synchronisierung einschalten' }) as HTMLButtonElement
    await nutzer.type(screen.getByLabelText('Passphrase'), PASSPHRASE)
    await nutzer.type(screen.getByLabelText('Wiederholen'), 'etwas anderes')
    expect(screen.getByText('Die Passphrasen stimmen nicht überein.')).toBeTruthy()
    expect(einschaltenKnopf().disabled).toBe(true)

    await nutzer.clear(screen.getByLabelText('Wiederholen'))
    await nutzer.type(screen.getByLabelText('Wiederholen'), PASSPHRASE)
    await nutzer.click(einschaltenKnopf())

    expect(await screen.findByRole('button', { name: 'Jetzt synchronisieren' }, { timeout: 10_000 })).toBeTruthy()
    expect(screen.getByText(`GitHub · ${REPO}`, { exact: false })).toBeTruthy()
    await waitFor(() => expect(screen.getByText('Keine')).toBeTruthy())
    expect(server.datei).not.toBeNull()
    expect(server.datei!.text).not.toContain(beispiel(1).buchungen.titel)
  }, 30_000)

  it('zweites Gerät: falsche Passphrase wird abgewiesen, richtige führt die Daten zusammen', async () => {
    // Anderes Gerät hat schon hochgeladen
    await speicher.bestandErsetzen({ ...leererBestand(), buchungen: [beispiel(1).buchungen] })
    await einschalten({ repo: REPO, token: TOKEN, passphrase: PASSPHRASE })
    await ausschalten()

    const eigene = { ...beispiel(2).buchungen }
    const { nutzer, gespeichert } = await zeigen(<SyncAnsicht zurueck={() => undefined} />, { buchungen: [eigene] })
    await verbinden(nutzer)
    expect(await screen.findByText(/Im Repository liegen schon Daten eines anderen Geräts/)).toBeTruthy()
    expect(screen.queryByLabelText('Wiederholen')).toBeNull()

    await nutzer.type(screen.getByLabelText('Passphrase'), 'falsche Passphrase')
    await nutzer.click(screen.getByRole('button', { name: 'Synchronisierung einschalten' }))
    expect(await screen.findByText('Die Passphrase passt nicht zu den Daten im Repository.', {}, { timeout: 10_000 })).toBeTruthy()
    expect(await kontoLesen()).toBeNull()

    await nutzer.clear(screen.getByLabelText('Passphrase'))
    await nutzer.type(screen.getByLabelText('Passphrase'), PASSPHRASE)
    await nutzer.click(screen.getByRole('button', { name: 'Synchronisierung einschalten' }))
    expect(await screen.findByRole('button', { name: 'Jetzt synchronisieren' }, { timeout: 10_000 })).toBeTruthy()

    const kennungen = [beispiel(1).buchungen.kennung, eigene.kennung].sort()
    // Die Ansicht schaltet sofort um, der erste Abgleich läuft danach
    await waitFor(async () => expect((await gespeichert()).buchungen.map((b) => b.kennung).sort()).toEqual(kennungen), { timeout: 10_000 })
    await waitFor(() => expect(screen.getByText('Keine')).toBeTruthy())
    expect(store.aktuell().buchungen.map((b) => b.kennung).sort()).toEqual(kennungen)
  }, 30_000)

  it('öffentliches Repository und Nur-Lese-Token werden gemeldet', async () => {
    server.privat = false
    const { nutzer } = await zeigen(<SyncAnsicht zurueck={() => undefined} />)
    await verbinden(nutzer)
    expect(await screen.findByText(/Das Repository ist öffentlich/)).toBeTruthy()
    expect(screen.queryByLabelText('Passphrase')).toBeNull()

    server.privat = true
    server.schreiben = false
    await nutzer.type(screen.getByLabelText('Token'), 'y')   // Änderung → neu testen
    await nutzer.click(screen.getByRole('button', { name: 'Verbindung testen' }))
    expect(await screen.findByText('Der Token darf dieses Repository nur lesen.')).toBeTruthy()
  })

  it('Ausschalten nach Rückfrage – zurück zur Einrichtung, Daten bleiben', async () => {
    await speicher.bestandErsetzen({ ...leererBestand(), buchungen: [beispiel(1).buchungen] })
    await einschalten({ repo: REPO, token: TOKEN, passphrase: PASSPHRASE })
    const { nutzer, gespeichert } = await zeigen(<SyncAnsicht zurueck={() => undefined} />, { buchungen: [beispiel(1).buchungen] })

    await nutzer.click(screen.getByRole('button', { name: 'Synchronisierung ausschalten' }))
    await nutzer.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Ausschalten' }))
    expect(await screen.findByText('3. Verbinden')).toBeTruthy()
    expect(await kontoLesen()).toBeNull()
    expect((await gespeichert()).buchungen).toHaveLength(1)
    expect(server.datei).not.toBeNull()
  }, 30_000)
})
