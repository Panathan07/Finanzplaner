/**
 * Umrechnung der SF-Symbol-Namen der bisherigen App in Lucide-Icons (SF Symbols sind außerhalb
 * von Apple-Apps nicht erlaubt). Der vollständige Symbol-Katalog mit Suche folgt in Schritt 5.
 */
const sfNachLucide: Record<string, string> = {
  house: 'house', 'house.fill': 'house', cart: 'shopping-cart', 'cart.fill': 'shopping-cart', basket: 'shopping-basket',
  car: 'car', 'car.fill': 'car', bus: 'bus', tram: 'train-front', 'tram.fill': 'train-front', airplane: 'plane',
  bicycle: 'person-cycling', fuelpump: 'fuel', gamecontroller: 'gamepad-2', repeat: 'repeat', shield: 'shield',
  tshirt: 'shirt', 'cross.case': 'briefcase-medical', 'heart.text.square': 'heart-pulse', pills: 'pill',
  'ellipsis.circle': 'circle-ellipsis', washer: 'washing-machine', 'fork.knife': 'utensils', 'cup.and.saucer': 'coffee',
  banknote: 'banknote', briefcase: 'briefcase', gift: 'gift', 'arrow.uturn.backward.circle': 'undo-2',
  'building.columns': 'landmark', 'questionmark.circle': 'circle-help', 'graduationcap': 'graduation-cap',
  book: 'book', 'figure.and.child.holdinghands': 'baby', pawprint: 'paw-print', dumbbell: 'dumbbell', film: 'film',
  'music.note': 'music', tv: 'tv', iphone: 'smartphone', wifi: 'wifi', bolt: 'zap', flame: 'flame', drop: 'droplet',
  'wineglass': 'wine', 'creditcard': 'credit-card', wallet: 'wallet', 'wallet.pass': 'wallet', 'doc.text': 'receipt',
  'eurosign.circle': 'piggy-bank', 'chart.line.uptrend.xyaxis': 'trending-up', building: 'building-complex', 'building.2': 'building-complex',
  shippingbox: 'package', envelope: 'mail', scissors: 'scissors', sparkles: 'sparkles', wrench: 'wrench', hammer: 'hammer',
  'piggybank': 'piggy-bank', 'hand.raised': 'hand-coins', 'person.2': 'users', 'beach.umbrella': 'umbrella',
  'bubbles.and.sparkles': 'sparkles', 'figure.run': 'dumbbell', sofa: 'sofa', desktopcomputer: 'monitor',
  heart: 'heart', percent: 'percent', 'figure.walk': 'person-standing', tag: 'tag',
}

/** SF-Name → Lucide-Name; unbekannte (auch „.fill“-Varianten) werden so gut es geht zugeordnet */
export function lucideFuerSF(sf: string): string {
  if (sfNachLucide[sf]) return sfNachLucide[sf]
  const ohneFill = sf.replace(/\.(fill|circle|square)$/g, '')
  if (sfNachLucide[ohneFill]) return sfNachLucide[ohneFill]
  return sf.includes('.') || sf === '' ? 'circle-help' : sf
}
