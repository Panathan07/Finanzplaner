/**
 * Architektur-Regeln (siehe PLAN-ARCHITEKTUR.md, Abschnitt 3): wer darf was importieren?
 *
 * Schichten (Ordner unter src/):
 *   ansichten   → darf alles außer Speicher-Werte (nur Typen) und Sync-Interna
 *   komponenten → logik, daten/modelle, daten/DatenKontext, daten/ereignisse, andere komponenten
 *   anwendung   → logik, daten/modelle, daten/arten (rein: kein Speicher, keine Oberfläche)
 *   logik       → logik, daten/modelle, daten/arten (Register, rein)
 *   daten       → daten, logik, anwendung, reine Sync-Teile (abgleich, altdatei, krypto)
 *   sync        → sync, daten, logik
 * Niemand außer App.tsx/main.tsx und den Ansichten selbst importiert aus `ansichten`.
 * Reine Typ-Importe (`import type`) sind immer erlaubt.
 */
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

const SRC = resolve(__dirname)

function dateien(ordner: string): string[] {
  return readdirSync(ordner).flatMap((n) => {
    const p = join(ordner, n)
    if (statSync(p).isDirectory()) return dateien(p)
    return /\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : []
  })
}

interface Import { von: string; nach: string; nurTyp: boolean }

function importe(datei: string): Import[] {
  const text = readFileSync(datei, 'utf8')
  const liste: Import[] = []
  const re = /^\s*(import|export)\s+(type\s+)?[^'"]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/gm
  for (const m of text.matchAll(re)) {
    const ziel = m[3] ?? m[4]
    if (!ziel.startsWith('.')) continue
    liste.push({ von: relative(SRC, datei), nach: relative(SRC, resolve(dirname(datei), ziel)), nurTyp: !!m[2] })
  }
  return liste
}

const schicht = (pfad: string) => (pfad.includes('/') ? pfad.split('/')[0] : 'wurzel')
const REIN_SYNC = new Set(['sync/abgleich', 'sync/altdatei', 'sync/krypto'])

function verstoss(i: Import): string | null {
  if (i.nurTyp) return null
  const von = schicht(i.von), nach = schicht(i.nach)
  const ziel = i.nach.replace(/\.(ts|tsx)$/, '')
  if (nach === 'ansichten' && von !== 'ansichten' && von !== 'wurzel') return 'Nur Ansichten und App dürfen Ansichten importieren'
  switch (von) {
    case 'logik':
    case 'anwendung':
      if (nach === 'logik' || ziel === 'daten/modelle' || ziel === 'daten/arten' || (von === 'anwendung' && nach === 'anwendung')) return null
      return `${von} ist rein: nur logik, daten/modelle und daten/arten`
    case 'komponenten':
      if (nach === 'logik' || nach === 'komponenten' || ['daten/modelle', 'daten/DatenKontext', 'daten/ereignisse'].includes(ziel)) return null
      return 'Komponenten: nur logik, komponenten, daten/modelle, DatenKontext, ereignisse'
    case 'daten':
      if (nach === 'daten' || nach === 'logik' || nach === 'anwendung' || REIN_SYNC.has(ziel)) return null
      return 'daten: nicht von Oberfläche oder Sync-Ablauf abhängen'
    case 'sync':
      if (nach === 'sync' || nach === 'logik' || (nach === 'daten' && ziel !== 'daten/DatenKontext')) return null
      return 'sync: nicht von Oberfläche oder Kontext abhängen'
    case 'ansichten':
      if (ziel === 'daten/speicher') return 'Ansichten: Speicher nur über Kontext/Anwendungsfälle'
      return null
    default:
      return null
  }
}

/** Bekannte Verstöße, die in einer späteren Phase verschwinden (Liste darf nur kürzer werden) */
const BEKANNT: string[] = []

describe('Architektur', () => {
  const alle = dateien(SRC).flatMap(importe)
  const gefunden = alle.flatMap((i) => {
    const grund = verstoss(i)
    return grund ? [`${i.von} → ${i.nach}: ${grund}`] : []
  })

  it('hält die Schichten ein', () => {
    const neu = gefunden.filter((v) => !BEKANNT.some((b) => v.startsWith(b)))
    expect(neu).toEqual([])
  })

  it('die Liste bekannter Verstöße ist aktuell', () => {
    const erledigt = BEKANNT.filter((b) => !gefunden.some((v) => v.startsWith(b)))
    expect(erledigt).toEqual([])
  })
})
