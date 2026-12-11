import { DynamicIcon, type IconName } from 'lucide-react/dynamic'
import type { BuchungsTyp, Kategorie } from '../daten/modelle'

/** Lucide-Symbol per Name (wird bei Bedarf nachgeladen) */
export function Symbol({ name, groesse = 20, farbe, strich = 2 }: { name: string; groesse?: number; farbe?: string; strich?: number }) {
  return <DynamicIcon name={name as IconName} size={groesse} color={farbe} strokeWidth={strich} fallback={() => <span style={{ width: groesse, height: groesse, display: 'inline-block' }} />} />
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
