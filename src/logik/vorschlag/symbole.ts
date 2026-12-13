/** Symbol für neue Kategorien aus der Bezeichnung */
import { normalisiert } from './hilfen'

/**
 * Kleiner Ersatz für Swifts `SymbolKatalog.suchen` (über 1000 SF-Symbole mit deutschen Begriffen):
 * Lucide-Symbol → normalisierte Wortanfänge. Erster Treffer gewinnt, sonst „tag“.
 */
const SYMBOL_BEGRIFFE: [string, string[]][] = [
  ['key-round', ['schlussel', 'schloss']],
  ['wrench', ['reparatur', 'werkstatt', 'handwerker', 'installateur', 'klempner']],
  ['hammer', ['werkzeug', 'baumarkt', 'renovierung', 'heimwerk']],
  ['scissors', ['friseur', 'frisor', 'schneider', 'haarschnitt']],
  ['music', ['musik', 'gitarre', 'klavier', 'gesang', 'konzert']],
  ['fuel', ['tank', 'benzin', 'diesel', 'sprit']],
  ['person-cycling', ['fahrrad', 'rad']],
  ['train-front', ['bahn', 'zug']],
  ['bus', ['bus']],
  ['car-taxi-front', ['taxi']],
  ['flower-2', ['blume', 'garten', 'pflanze', 'gartner']],
  ['coffee', ['kaffee', 'cafe']],
  ['beer', ['bier', 'kneipe', 'bar']],
  ['pizza', ['pizza']],
  ['cake', ['kuchen', 'torte', 'konditor', 'geburtstag']],
  ['pill', ['medikament', 'tablette', 'apothek', 'vitamin']],
  ['stethoscope', ['arzt', 'klinik', 'praxis', 'therap']],
  ['dog', ['hund']],
  ['cat', ['katze']],
  ['graduation-cap', ['schul', 'studium', 'uni', 'kurs', 'seminar', 'lehrgang']],
  ['book-open', ['buch', 'bucher', 'bibliothek']],
  ['umbrella', ['schirm', 'regen']],
  ['ticket', ['ticket', 'eintritt', 'karte']],
  ['shopping-bag', ['shop', 'laden', 'boutique', 'einkauf']],
  ['smartphone', ['handy', 'smartphone', 'telefon']],
  ['laptop', ['laptop', 'computer', 'notebook']],
  ['printer', ['drucker', 'druck']],
  ['headphones', ['kopfhorer']],
  ['hotel', ['hotel', 'pension', 'ubernachtung']],
  ['tent', ['camping', 'zelt']],
  ['plane', ['flug', 'urlaub', 'reise']],
  ['palette', ['kunst', 'malen', 'farbe']],
  ['camera', ['foto', 'kamera']],
  ['film', ['kino', 'film']],
  ['tv', ['fernseh', 'streaming']],
  ['newspaper', ['zeitung', 'magazin']],
  ['dumbbell', ['fitness', 'training', 'sport']],
  ['footprints', ['wander', 'lauf']],
  ['baby', ['baby', 'kind', 'kita']],
  ['gem', ['schmuck', 'juwelier', 'ring']],
  ['glasses', ['brille', 'optiker']],
  ['watch', ['uhr']],
  ['plug', ['strom', 'elektr']],
  ['droplet', ['wasser']],
  ['flame', ['gas', 'heizung', 'brennholz']],
  ['trash-2', ['mull', 'abfall', 'entsorgung']],
  ['truck', ['umzug', 'transport', 'spedition', 'lieferung']],
  ['paint-roller', ['maler', 'tapete', 'streichen']],
  ['church', ['kirche', 'kollekte']],
  ['hand-heart', ['spende', 'hilfe']],
  ['gavel', ['anwalt', 'gericht', 'notar']],
  ['scale', ['steuer', 'recht']],
  ['building-complex', ['buro', 'firma']],
  ['coins', ['munze', 'kleingeld']],
  ['receipt', ['quittung', 'beleg', 'gebuhr']],
  ['gift', ['geschenk', 'gutschein']],
  ['sparkles', ['reinigung', 'putz', 'kosmetik']],
]

/** Lucide-Symbol für einen Kategorienamen (Ersatz für `SymbolKatalog.suchen(name).first ?? "tag"`) */
export function symbolFuer(name: string): string {
  const woerter = normalisiert(name).split(/[ ,-]+/).filter((w) => w !== '')
  for (const [symbol, begriffe] of SYMBOL_BEGRIFFE) {
    if (woerter.some((w) => begriffe.some((b) => w.startsWith(b)))) return symbol
  }
  return 'tag'
}
