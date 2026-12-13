/** Kategorie-Vorschlag: Verlauf, Kategoriennamen und Stichwörter der Reihe nach */
import { FALLBACK, type BuchungsTyp, type Kategorie } from '../../daten/modelle'
import { freieFarbe } from '../kategorien'
import { type Ergebnis, laenge, normalisiert, woerterVon } from './hilfen'
import { ausVerlauf, type Verlauf } from './verlauf'
import { FUELLWOERTER, passt, type Thema, themaPasstZu, THEMEN } from './themen'
import { symbolFuer } from './symbole'

/**
 * Vorschlag für die Bezeichnung – oder null, wenn nichts Passendes erkannt wurde.
 * @param kategorien alle Kategorien (beide Typen; gefiltert wird hier)
 * @param abgelehnt Namen neuer Kategorien, deren Anlegen der Nutzer abgelehnt hat
 */
export function vorschlagen(
  titel: string,
  typ: BuchungsTyp,
  verlauf: Verlauf,
  kategorien: readonly Kategorie[],
  abgelehnt: ReadonlySet<string> = new Set(),
): Ergebnis | null {
  const text = normalisiert(titel)
  if (laenge(text) < 2) return null
  const woerter = woerterVon(text)
  const desTyps = kategorien.filter((k) => k.typ === typ)
  const alleNamen = desTyps.map((k) => k.name)
  const vorhandene = alleNamen.filter((n) => n !== FALLBACK)

  // 1. Frühere Buchungen
  const ausV = ausVerlauf(text, woerter, typ, verlauf, vorhandene)
  if (ausV !== null) return { art: 'vorhanden', name: ausV, grund: 'verlauf' }

  // 2. Kategoriename steckt in der Bezeichnung
  for (const k of vorhandene) {
    const n = normalisiert(k)
    if (laenge(n) < 3) continue
    if (woerter.some((w) => w === n || (laenge(n) >= 4 && w.startsWith(n))) || (n.includes(' ') && text.includes(n))) {
      return { art: 'vorhanden', name: k, grund: 'bezeichnung' }
    }
  }

  // 3. Stichwörter – ein Treffer im ersten Wort zählt am meisten (+100), sonst gewinnt das längste Stichwort
  let bestes: { thema: Thema; punkte: number } | null = null
  const erstes = woerter[0] ?? ''
  for (const th of THEMEN) {
    if (th.typ !== typ) continue
    for (const s of th.stichwoerter) {
      if (!passt(s, woerter, text)) continue
      const amAnfang = s.includes(' ') ? text.startsWith(s) : passt(s, [erstes], erstes)
      const punkte = laenge(s) + (amAnfang ? 100 : 0)
      if (punkte > (bestes?.punkte ?? 0)) bestes = { thema: th, punkte }
    }
  }
  if (!bestes) {
    // 4. Nichts bekannt → neue Kategorie nach der Bezeichnung benennen
    return ausBezeichnung(titel, typ, kategorien, abgelehnt)
  }
  const th = bestes.thema

  const k = vorhandene.find((v) => themaPasstZu(th, normalisiert(v)))
  if (k !== undefined) return { art: 'vorhanden', name: k, grund: 'bezeichnung' }

  // Gibt es die Kategorie unter dem Namen schon (z. B. als „Sonstiges“-Ersatz)? Dann nichts anlegen.
  if (abgelehnt.has(th.name) || !alleNamen.every((n) => normalisiert(n) !== normalisiert(th.name))) return null
  return { art: 'neu', name: th.name, symbol: th.symbol, farbe: freieFarbe([...kategorien], typ) }
}

/**
 * Letzter Ausweg: das aussagekräftigste (längste) Wort der Bezeichnung als neue Kategorie
 * („Schlüsseldienst Notfall“ → „Schlüsseldienst“).
 */
function ausBezeichnung(
  titel: string,
  typ: BuchungsTyp,
  kategorien: readonly Kategorie[],
  abgelehnt: ReadonlySet<string>,
): Ergebnis | null {
  const kandidaten = titel
    .normalize('NFC')
    .split(/[^\p{L}\p{M}-]+/u)
    .map((w) => w.replace(/^-+|-+$/g, ''))
    .filter((w) => laenge(w) >= 3 && !FUELLWOERTER.has(normalisiert(w)))
  // Längstes Wort (bei Gleichstand das erste)
  let wort: string | null = null
  for (const w of kandidaten) if (wort === null || laenge(w) > laenge(wort)) wort = w
  if (wort === null) return null
  const zeichen = Array.from(wort)
  const name = zeichen[0].toUpperCase() + zeichen.slice(1).join('')

  const n = normalisiert(name)
  if (abgelehnt.has(name) || kategorien.some((k) => k.typ === typ && normalisiert(k.name) === n)) return null
  return { art: 'neu', name, symbol: symbolFuer(name), farbe: freieFarbe([...kategorien], typ) }
}
