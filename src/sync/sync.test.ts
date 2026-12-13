import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Buchung } from '../daten/modelle'
import * as speicher from '../daten/speicher'
import { abgleichen, ausschalten, einschalten, kontoLesen, statusLaden, syncStatus, type SyncKonto } from './sync'
import { SCHEMA } from './abgleich'
import { entschluesseln, verschluesseln, KryptoFehler } from './krypto'
import { repoPruefen } from './github'

// MARK: Simuliertes GitHub

interface Server {
  datei: { text: string; sha: string } | null
  schreibvorgaenge: number
  /** Wird vor dem nächsten PUT einmal ausgeführt (anderes Gerät schreibt dazwischen) */
  dazwischen?: () => void
}

let server: Server
let shaZaehler = 0

function antwort(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function fetchNachbau(url: string, init: RequestInit = {}): Promise<Response> {
  const pfad = new URL(url).pathname
  if (pfad === '/repos/ich/daten') return Promise.resolve(antwort(200, { private: true, permissions: { push: true } }))
  if (pfad !== '/repos/ich/daten/contents/daten.enc') return Promise.resolve(antwort(404, {}))
  if ((init.method ?? 'GET') === 'GET') {
    if (!server.datei) return Promise.resolve(antwort(404, {}))
    const bytes = new TextEncoder().encode(server.datei.text)
    return Promise.resolve(antwort(200, { sha: server.datei.sha, encoding: 'base64', size: bytes.length, content: Buffer.from(bytes).toString('base64') }))
  }
  server.dazwischen?.()
  server.dazwischen = undefined
  const body = JSON.parse(init.body as string) as { content: string; sha?: string }
  if ((server.datei?.sha ?? undefined) !== body.sha) return Promise.resolve(antwort(409, {}))
  const sha = `sha-${++shaZaehler}`
  server.datei = { text: Buffer.from(body.content, 'base64').toString('utf8'), sha }
  server.schreibvorgaenge++
  return Promise.resolve(antwort(200, { content: { sha } }))
}

// MARK: Geräte (jeweils eigener lokaler Speicher)

type Geraet = Map<string, unknown>
const SCHLUESSEL = ['sync.konto', 'sync.basis', 'sync.letzter', 'sync.offen']
let aktuell = 'A'
const geraete = new Map<string, Geraet>()

async function wechseln(name: string) {
  const sichern: Geraet = new Map()
  sichern.set('bestand', await speicher.bestandLaden())
  for (const k of SCHLUESSEL) sichern.set(k, await speicher.wert(k))
  geraete.set(aktuell, sichern)

  const ziel = geraete.get(name)
  await speicher.bestandErsetzen((ziel?.get('bestand') as speicher.Bestand) ?? { buchungen: [], auftraege: [], vorlagen: [], kategorien: [], konten: [], wertpapiere: [], bewertungen: [] })
  for (const k of SCHLUESSEL) {
    const w = ziel?.get(k)
    if (w === undefined) await speicher.wertLoeschen(k)
    else await speicher.wertSetzen(k, w)
  }
  aktuell = name
  await statusLaden()
}

const konto: SyncKonto = { repo: 'ich/daten', token: 'github_pat_test', passphrase: 'Sehr geheime Passphrase' }

function buchung(kennung: string, titel: string, betrag = 1000): Buchung {
  return {
    kennung, titel, betrag, datum: new Date(2026, 11, 10).getTime(), typ: 'Ausgabe', kategorie: 'Sonstiges',
    notiz: '', wiederkehrend: false, dauerauftragID: null,
  }
}

const titel = async () => (await speicher.bestandLaden()).buchungen.map((b) => b.titel).sort()

beforeEach(() => {
  server = { datei: null, schreibvorgaenge: 0 }
  aktuell = 'A'
  geraete.clear()
  vi.stubGlobal('fetch', vi.fn(fetchNachbau))
})

afterEach(async () => {
  await ausschalten()
  await speicher.bestandErsetzen({ buchungen: [], auftraege: [], vorlagen: [], kategorien: [], konten: [], wertpapiere: [], bewertungen: [] })
  await speicher.schliessen()
  vi.unstubAllGlobals()
})

describe('Verschlüsselung', () => {
  it('hin und zurück, falsche Passphrase wird erkannt', async () => {
    const text = await verschluesseln({ hallo: 'Welt', zahl: 42 }, 'richtig')
    expect(text).not.toContain('Welt')
    const { wert } = await entschluesseln<{ hallo: string }>(text, 'richtig')
    expect(wert.hallo).toBe('Welt')
    await expect(entschluesseln(text, 'falsch')).rejects.toBeInstanceOf(KryptoFehler)
  })

  it('gleiche Daten ergeben jedes Mal anderen Geheimtext (frischer IV)', async () => {
    const a = await verschluesseln([1, 2, 3], 'pw', 'AAAAAAAAAAAAAAAAAAAAAA==')
    const b = await verschluesseln([1, 2, 3], 'pw', 'AAAAAAAAAAAAAAAAAAAAAA==')
    expect(a).not.toBe(b)
  })
})

describe('Repository-Angabe', () => {
  it('akzeptiert Name und Link', () => {
    expect(repoPruefen('ich/daten')).toBe('ich/daten')
    expect(repoPruefen(' https://github.com/ich/finanz-daten.git ')).toBe('ich/finanz-daten')
    expect(repoPruefen('nur-name')).toBeNull()
  })
})

describe('Abgleich über GitHub', () => {
  it('erstes Gerät lädt hoch, zweites übernimmt, Änderungen laufen in beide Richtungen', async () => {
    await speicher.sichern('buchungen', [buchung('B1', 'Rewe')])
    await einschalten(konto)
    expect(server.schreibvorgaenge).toBe(1)
    expect(server.datei!.text).not.toContain('Rewe')

    await wechseln('B')
    await speicher.sichern('buchungen', [buchung('B2', 'Kino')])
    await einschalten(konto)
    expect(await titel()).toEqual(['Kino', 'Rewe'])

    await wechseln('A')
    await abgleichen()
    expect(await titel()).toEqual(['Kino', 'Rewe'])
  }, 30_000)

  it('Löschen auf einem Gerät kommt auf dem anderen an', async () => {
    await speicher.sichern('buchungen', [buchung('B1', 'Rewe'), buchung('B2', 'Kino')])
    await einschalten(konto)
    await wechseln('B')
    await einschalten(konto)
    await speicher.loeschen('buchungen', ['B2'])
    await abgleichen()

    await wechseln('A')
    await abgleichen()
    expect(await titel()).toEqual(['Rewe'])
  }, 30_000)

  it('Schreibkonflikt: anderes Gerät schreibt dazwischen → neu lesen, nichts geht verloren', async () => {
    await einschalten(konto)
    await wechseln('B')
    await einschalten(konto)
    await wechseln('A')

    // Gerät B schreibt genau zwischen Lesen und Schreiben von A
    const vonB = await verschluesseln(
      { buchungen: { B9: buchung('B9', 'Von B') }, auftraege: {}, vorlagen: {}, kategorien: [], geloescht: {} },
      konto.passphrase,
    )
    server.dazwischen = () => {
      server.datei = { text: vonB, sha: 'sha-von-b' }
    }
    await speicher.sichern('buchungen', [buchung('A1', 'Von A')])
    await abgleichen()

    expect(await titel()).toEqual(['Von A', 'Von B'])
    const { wert } = await entschluesseln<{ buchungen: Record<string, Buchung> }>(server.datei!.text, konto.passphrase)
    expect(Object.keys(wert.buchungen).sort()).toEqual(['A1', 'B9'])
  }, 30_000)

  it('schreibt die Schema-Version mit; Datei einer neueren App-Version wird nicht überschrieben', async () => {
    await speicher.sichern('buchungen', [buchung('B1', 'Rewe')])
    await einschalten(konto)
    const { wert } = await entschluesseln<{ schema?: number }>(server.datei!.text, konto.passphrase)
    expect(wert.schema).toBe(SCHEMA)

    // Ein anderes Gerät mit neuerer App schreibt Schema + 1
    server.datei = { text: await verschluesseln({ ...wert, schema: SCHEMA + 1 }, konto.passphrase), sha: 'sha-neu' }
    await speicher.sichern('buchungen', [buchung('B2', 'Kino')])
    await abgleichen()
    expect(syncStatus().fehler).toMatch(/neueren Version/)
    expect(server.datei.sha).toBe('sha-neu')   // nicht überschrieben
    expect(await titel()).toEqual(['Kino', 'Rewe'])   // lokal bleibt alles
  }, 30_000)

  it('falsche Passphrase auf dem zweiten Gerät: nichts wird eingeschaltet', async () => {
    await speicher.sichern('buchungen', [buchung('B1', 'Rewe')])
    await einschalten(konto)
    await wechseln('B')
    await expect(einschalten({ ...konto, passphrase: 'falsch' })).rejects.toBeInstanceOf(KryptoFehler)
    expect(await kontoLesen()).toBeNull()
    expect(server.schreibvorgaenge).toBe(1)
  }, 30_000)
})
