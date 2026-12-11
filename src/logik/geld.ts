/**
 * Geldbeträge werden immer als ganze Cent gespeichert (nie als Gleitkommazahl),
 * damit 0,1 + 0,2 nicht 0,30000000000000004 ergibt.
 */
export type Cent = number

const euroFormat = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' })

/** 1250 → „12,50 €“ */
export function euro(cent: Cent): string {
  return euroFormat.format(cent / 100)
}

/** „12,5“ / „1.234,56“ / „12“ → Cent; ungültig oder ≤ 0 → null */
export function centAusText(text: string): Cent | null {
  const sauber = text.trim().replace(/\./g, '').replace(',', '.')
  if (!/^\d+(\.\d{0,2})?$/.test(sauber)) return null
  const [ganz, nachkomma = ''] = sauber.split('.')
  const cent = Number(ganz) * 100 + Number(nachkomma.padEnd(2, '0'))
  return cent > 0 ? cent : null
}
