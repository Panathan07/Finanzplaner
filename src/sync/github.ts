/**
 * Zugriff auf eine Datei in einem (privaten) GitHub-Repository über die REST-API.
 * Der Zugang ist ein „Fine-grained Personal Access Token“, beschränkt auf genau dieses
 * Repository mit der Berechtigung „Contents: Read and write“.
 */
import { ausBase64, zuBase64 } from './krypto'

export interface Konto {
  /** „besitzer/name“ */
  repo: string
  token: string
}

export const DATEI = 'daten.enc'
const API = 'https://api.github.com'

export type GithubFehlerArt = 'zugang' | 'nichtGefunden' | 'konflikt' | 'netz' | 'limit' | 'sonstiges'

export class GithubFehler extends Error {
  art: GithubFehlerArt
  constructor(art: GithubFehlerArt, message: string) {
    super(message)
    this.name = 'GithubFehler'
    this.art = art
  }
}

export function repoPruefen(text: string): string | null {
  const t = text.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '')
  return /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(t) ? t : null
}

async function anfrage(konto: Konto, pfad: string, init: RequestInit = {}): Promise<Response> {
  let antwort: Response
  try {
    antwort = await fetch(`${API}/repos/${konto.repo}${pfad}`, {
      ...init,
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${konto.token.trim()}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    })
  } catch {
    throw new GithubFehler('netz', 'Keine Verbindung zu GitHub. Bist du online?')
  }
  if (antwort.ok) return antwort
  if (antwort.status === 401) throw new GithubFehler('zugang', 'Der Token ist ungültig oder abgelaufen.')
  if (antwort.status === 403 || antwort.status === 429) {
    if (antwort.headers.get('x-ratelimit-remaining') === '0') {
      throw new GithubFehler('limit', 'GitHub hat zu viele Anfragen gezählt. Bitte später noch einmal versuchen.')
    }
    throw new GithubFehler('zugang', 'Der Token darf dieses Repository nicht beschreiben (Berechtigung „Contents: Read and write“ fehlt).')
  }
  if (antwort.status === 404) throw new GithubFehler('nichtGefunden', 'Repository nicht gefunden – Name prüfen und ob der Token dafür freigegeben ist.')
  if (antwort.status === 409 || antwort.status === 422) throw new GithubFehler('konflikt', 'Die Datei wurde gerade von einem anderen Gerät geändert.')
  throw new GithubFehler('sonstiges', `GitHub antwortet mit Fehler ${antwort.status}.`)
}

export interface RepoInfo {
  privat: boolean
  schreiben: boolean
}

/** „Verbindung testen“: Repository erreichbar, privat und beschreibbar? */
export async function repoInfo(konto: Konto): Promise<RepoInfo> {
  const r = (await (await anfrage(konto, '')).json()) as { private?: boolean; permissions?: { push?: boolean } }
  return { privat: r.private === true, schreiben: r.permissions?.push !== false }
}

export interface DateiStand {
  text: string
  sha: string
}

/** Datei lesen; `null`, wenn es sie noch nicht gibt */
export async function dateiLesen(konto: Konto, pfad = DATEI): Promise<DateiStand | null> {
  let antwort: Response
  try {
    antwort = await anfrage(konto, `/contents/${pfad}`)
  } catch (e) {
    if (e instanceof GithubFehler && e.art === 'nichtGefunden') {
      // Unterscheiden: Datei fehlt (normal beim ersten Mal) oder Repository fehlt
      await repoInfo(konto)
      return null
    }
    throw e
  }
  const j = (await antwort.json()) as { sha: string; content?: string; encoding?: string; size?: number }
  let base64 = j.encoding === 'base64' ? j.content ?? '' : ''
  if (!base64 && (j.size ?? 0) > 0) {
    // Dateien über 1 MB liefert die Contents-API ohne Inhalt → über die Blob-API holen
    const blob = (await (await anfrage(konto, `/git/blobs/${j.sha}`)).json()) as { content: string }
    base64 = blob.content
  }
  return { text: new TextDecoder().decode(ausBase64(base64)), sha: j.sha }
}

/** Datei schreiben; mit `sha` nur, wenn sie seitdem niemand geändert hat (sonst GithubFehler „konflikt“) */
export async function dateiSchreiben(konto: Konto, text: string, sha: string | null, pfad = DATEI): Promise<string> {
  const antwort = await anfrage(konto, `/contents/${pfad}`, {
    method: 'PUT',
    body: JSON.stringify({
      message: 'Abgleich',
      content: zuBase64(new TextEncoder().encode(text)),
      ...(sha ? { sha } : {}),
    }),
  })
  const j = (await antwort.json()) as { content: { sha: string } }
  return j.content.sha
}
