import { useSyncExternalStore } from 'react'
import { symbolDaten, symboleBeobachten, symboleLaden } from '../logik/symbolLader'
import type { BuchungsTyp, Kategorie } from '../daten/modelle'

/** Lucide-Symbol per Name – aus der beim Start geladenen Symboltabelle (eine Datei, offline verfügbar) */
export function Symbol({ name, groesse = 20, farbe, strich = 2 }: { name: string; groesse?: number; farbe?: string; strich?: number }) {
  const daten = useSyncExternalStore(symboleBeobachten, symbolDaten)
  if (!daten) {
    void symboleLaden()
    return <span style={{ width: groesse, height: groesse, display: 'inline-block' }} />
  }
  const Komponente = daten.tabelle[name] ?? daten.tabelle['circle-help']
  return <Komponente size={groesse} color={farbe} strokeWidth={strich} />
}

/** Rundes Kategorie-Symbol in der Kategoriefarbe (wie in den Listen der App) */
export function KategorieSymbol({ kategorie, groesse = 36 }: { kategorie?: Pick<Kategorie, 'symbol' | 'farbe'>; groesse?: number }) {
  const farbe = kategorie?.farbe ?? '#8E8E93'
  return (
    <span className="kategorie-symbol" style={{ width: groesse, height: groesse, background: `${farbe}26`, color: farbe }}>
      <Symbol name={kategorie?.symbol ?? 'circle-help'} groesse={Math.round(groesse * 0.5)} />
    </span>
  )
}

/** Kategorie per Name (und Typ) finden – wie `KategorienSpeicher.finde` */
export function findeKategorie(alle: Kategorie[], name: string, typ?: BuchungsTyp): Kategorie | undefined {
  return typ ? alle.find((k) => k.name === name && k.typ === typ) : alle.find((k) => k.name === name)
}
