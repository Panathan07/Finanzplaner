/**
 * Bankumsätze bereinigen: persönliche Daten (IBAN, BIC, Referenzen, Kartendaten, Nummern) entfernen,
 * aus der Gegenseite einen kurzen Händler-/Namen machen und aus dem Verwendungszweck nur den
 * Kerninhalt für die Notiz behalten.
 */
import type { Bankumsatz } from './sparkasse'

// MARK: - Persönliche Daten

/** SEPA-Kürzel, deren Inhalt komplett wegfällt (Referenzen, Gläubiger, abweichende Konten) */
const SEPA_WEG = ['EREF', 'MREF', 'CRED', 'KREF', 'ABWA', 'ABWE', 'PURP', 'DEBT', 'COAM', 'OAMT', 'SQTP', 'BREF', 'RREF']

/** Stichwörter, nach denen eine Nummer folgt (Stichwort und Nummer fallen weg) */
const NUMMER_WOERTER = [
  'kd\\.?-?nr\\.?', 'kunden-?nr\\.?', 'kundennummer', 'vertrags?-?nr\\.?', 'vertragsnummer', 'vertragskonto',
  're\\.?-?nr\\.?', 'rg\\.?-?nr\\.?', 'rechnungs?-?nr\\.?', 'rechnungsnummer', 'rechnung nr\\.?', 'beleg-?nr\\.?',
  'auftrags?-?nr\\.?', 'bestell-?nr\\.?', 'bestellnummer', 'mitglieds?-?nr\\.?', 'versicherungs?-?nr\\.?',
  'vers\\.?-?nr\\.?', 'policen?-?nr\\.?', 'zahlungsreferenz', 'referenz', 'ref\\.?', 'tan', 'terminal', 'trx',
  'transaktion', 'folgenr\\.?', 'folge-?nr\\.?', 'verfalld\\.?', 'karte\\s*\\d?', 'debitk\\.?\\s*\\d?', 'kartennr\\.?',
  'iban:?', 'bic:?', 'blz:?', 'konto:?', 'kto\\.?:?', 'gläubiger-?id:?', 'glaeubiger-?id:?', 'mandat:?', 'mandatsref\\.?:?',
  'end-to-end-ref\\.?:?', 'e2e:?', 'id:?', 'personal-?nr\\.?', 'isin:?', 'wkn:?', 'mitgl(?:ieds)?\\.?-?nr\\.?',
]

/**
 * Entfernt alles Persönliche bzw. Technische: IBAN, BIC, SEPA-Referenzen, Karten- und Terminaldaten,
 * Datum/Uhrzeit, Kunden-/Vertrags-/Rechnungsnummern und lange Ziffernfolgen.
 */
export function persoenlichesEntfernen(text: string): string {
  let t = ` ${text} `

  // SEPA-Kürzel: „EREF+…“ bis zum nächsten Kürzel weg; bei „SVWZ+“ nur das Kürzel
  t = t.replace(new RegExp(`\\b(?:${SEPA_WEG.join('|')})\\+.*?(?=\\b[A-Z]{4}\\+|$)`, 'g'), ' ')
  t = t.replace(/\bSVWZ\+/g, ' ')

  // IBAN (auch mit Leerzeichen) und BIC
  t = t.replace(/\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,3})?\b/g, ' ')
  t = t.replace(/\b(?:BIC|SWIFT)[:\s]+[A-Z0-9]{8,11}\b/gi, ' ')
  t = t.replace(/\b[A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?\b(?=\s|$)/g, (m) => (/\d/.test(m) ? ' ' : m))

  // PayPal-Referenzen („1041234567890/PP.1234.PP/.“)
  t = t.replace(/\b\d*\/?PP\.\d+\.PP\/?\.?/gi, ' ')

  // Datum und Uhrzeit
  t = t.replace(/\b\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?)?\b/g, ' ')
  t = t.replace(/\b\d{1,2}\.\d{1,2}\.(?:\d{4}|\d{2})?(?:\s+\d{1,2}[.:]\d{2}(?:[.:]\d{2})?)?\b/g, ' ')
  t = t.replace(/\b\d{1,2}[.:]\d{2}(?:[.:]\d{2})?\s*(?:uhr)?\b/gi, ' ')
  t = t.replace(/\b\d{1,2}[/-](?:20)?\d{2}\b/g, ' ')                // 12/2026, 12-26, 2028-12 (Verfall)
  t = t.replace(/\b(?:20)\d{2}[/-]\d{1,2}\b/g, ' ')

  // Stichwort + Nummer („Kd.Nr. 123/45“, „Karte1 2028-12“, „Terminal 6789“)
  // (die Nummer muss eine Ziffer enthalten – „Tanken“ bleibt stehen)
  t = t.replace(new RegExp(`(?:^|\\s)(?:${NUMMER_WOERTER.join('|')})(?=[\\s:.#-]|\\d)[\\s:.#-]*[A-Z0-9./-]*\\d[A-Z0-9./-]*`, 'gi'), ' ')
  t = t.replace(/\b(?:karte|debitk\.?)\s*\d\b/gi, ' ')

  // Übrig gebliebene Stichwörter ohne Nummer („IBAN:“, „BIC:“)
  t = t.replace(/\b(?:IBAN|BIC|BLZ|SWIFT|ISIN|WKN|Mandatsref\.?|Gl(?:ä|ae)ubiger-?ID)\b:?/gi, ' ')

  // Kartenhinweise ohne Nummer
  t = t.replace(/\b(?:girocard|maestro|v ?pay|visa debit|debit ?mastercard|kontaktlos|nfc|apple ?pay|google ?pay)\b/gi, ' ')

  // Lange Ziffernfolgen (ab 6 Stellen) und Mischcodes mit vielen Ziffern („AB12C34D56E78“)
  t = t.replace(/\b\d[\d\s./-]{4,}\d\b/g, (m) => (m.replace(/\D/g, '').length >= 6 ? ' ' : m))
  t = t.replace(/\b[A-Z0-9-]{8,}\b/gi, (m) => ((m.match(/\d/g)?.length ?? 0) >= 4 ? ' ' : m))

  return t.replace(/\s+/g, ' ').replace(/^[\s,.;:/+-]+|[\s,.;:/+-]+$/g, '').trim()
}

// MARK: - Händler / Name

/** Bekannte Marken – „REWE Markt GmbH//Berlin/DE“ → „REWE“ */
const MARKEN: [RegExp, string][] = [
  [/\brewe\b/i, 'REWE'], [/\bedeka\b/i, 'EDEKA'], [/\baldi\b/i, 'ALDI'], [/\blidl\b/i, 'Lidl'], [/\bnetto\b/i, 'Netto'],
  [/\bpenny\b/i, 'Penny'], [/\bkaufland\b/i, 'Kaufland'], [/\bdm[ -]?(?:drogerie|fil)|\bdm\b(?=.*drogerie)/i, 'dm'],
  [/\brossmann\b/i, 'Rossmann'], [/\bm(?:ue|ü)ller\b(?=.*(?:drogerie|handels|ltd|sagt danke))/i, 'Müller'],
  [/\bikea\b/i, 'IKEA'], [/\bamazon|amzn\b/i, 'Amazon'], [/\bnetflix\b/i, 'Netflix'], [/\bspotify\b/i, 'Spotify'],
  [/\bdisney\s?plus|disney\+/i, 'Disney+'], [/\bapple\.com|itunes\b/i, 'Apple'], [/\bgoogle\b/i, 'Google'],
  [/\bdeutsche bahn|\bdb vertrieb|\bdb fernverkehr\b/i, 'Deutsche Bahn'], [/\bbvg\b/i, 'BVG'], [/\bmvg\b/i, 'MVG'],
  [/\bshell\b/i, 'Shell'], [/\baral\b/i, 'Aral'], [/\besso\b/i, 'Esso'], [/\btotal ?energies\b/i, 'TotalEnergies'],
  [/\bzalando\b/i, 'Zalando'], [/\bh ?& ?m\b|hennes/i, 'H&M'], [/\bmediamarkt|media markt\b/i, 'MediaMarkt'],
  [/\bsaturn\b/i, 'Saturn'], [/\blieferando\b/i, 'Lieferando'], [/\bwolt\b/i, 'Wolt'], [/\buber\b/i, 'Uber'],
  [/\bvodafone\b/i, 'Vodafone'], [/\btelekom\b/i, 'Telekom'], [/\bo2\b|telefonica/i, 'O2'], [/\b1&1\b/i, '1&1'],
  [/\bard\W+zdf|\brundfunk\b|rundfunk ?beitrag|beitragsservice\b/i, 'Rundfunkbeitrag'], [/\bmcdonald/i, "McDonald's"],
  [/\bburger king\b/i, 'Burger King'], [/\bstarbucks\b/i, 'Starbucks'], [/\bdecathlon\b/i, 'Decathlon'],
  [/\bobi\b/i, 'OBI'], [/\bhornbach\b/i, 'Hornbach'], [/\btoom\b/i, 'toom'], [/\bbauhaus\b/i, 'Bauhaus'],
  [/\bfressnapf\b/i, 'Fressnapf'], [/\bthalia\b/i, 'Thalia'], [/\btk maxx\b/i, 'TK Maxx'], [/\bprimark\b/i, 'Primark'],
  [/\bflixbus|flix ?train\b/i, 'Flix'], [/\blufthansa\b/i, 'Lufthansa'], [/\bryanair\b/i, 'Ryanair'],
  [/\bairbnb\b/i, 'Airbnb'], [/\bnintendo\b/i, 'Nintendo'], [/\bsony interactive|playstation\b/i, 'PlayStation'],
  [/\bs[\s-]?broker\b/i, 'S Broker'], [/\bdeka(?:bank)?\b/i, 'Deka'], [/\bunion[\s-]?investment\b/i, 'Union Investment'],
  [/\btrade[\s-]?republic\b/i, 'Trade Republic'], [/\bscalable[\s-]?capital\b/i, 'Scalable Capital'],
  [/\bhuk[- ]?coburg\b/i, 'HUK-COBURG'], [/\bgamestop\b/i, 'GameStop'], [/\bbooking\.com\b/i, 'Booking.com'], [/\bsteam\b|valve/i, 'Steam'],
]

/** Zahlungsdienstleister – der eigentliche Händler steht dann im Verwendungszweck */
const DIENSTLEISTER = /\b(?:paypal|klarna|sofort ?gmbh|amazon payments|sumup|adyen|stripe|mollie|unzer|computop|payone|wirecard|ratepay|afterpay|riverty|google payment|apple distribution)\b/i

/** Rechtsformen und Zusätze, die im Namen nichts verraten */
const ZUSAETZE = /\b(?:gmbh|mbh|ag|se|kg|ohg|gbr|ug|corporation|corp\.?|ireland|operations|e\.?\s?k\.?|e\.?\s?v\.?|co\.?|& co\.?|ltd\.?|limited|inc\.?|llc|b\.?v\.?|n\.?v\.?|s\.?a\.?r\.?l\.?|s\.?c\.?a\.?|s\.?a\.?|et cie|ab|as|aps|oy|plc|holding|europe|deutschland|germany|filiale|fil\.?|niederlassung|sagt danke)\b\.?/gi

/** „STADTWERKE MUSTERSTADT“ → „Stadtwerke Musterstadt“ (nur bei durchgehender Großschreibung) */
function schoeneSchreibung(text: string): string {
  if (text !== text.toUpperCase() || !/[A-ZÄÖÜ]{4}/.test(text)) return text
  return text.toLowerCase().replace(/(^|[\s/&-])(\p{L})/gu, (_, vor: string, b: string) => vor + b.toUpperCase())
}

function marke(text: string): string | null {
  for (const [muster, name] of MARKEN) if (muster.test(text)) return name
  return null
}

/** Name aufräumen: „Ort/Land“-Anhang der Sparkasse, Rechtsformen, Nummern, Großschreibung */
export function nameBereinigen(roh: string): string {
  let t = roh.split('//')[0]                       // „REWE Markt GmbH//Berlin/DE“
  t = persoenlichesEntfernen(t)
  const m = marke(t)
  if (m) return m
  t = t.replace(ZUSAETZE, ' ').replace(/\s+/g, ' ').replace(/^[\s,.;:/&+-]+|[\s,.;:/&+-]+$/g, '').trim()
  // „Nintendo of (Europe SE)“ → kein hängendes „of“/„und“ am Ende
  t = t.replace(/(?:\s+(?:of|the|de|du|la|und|and|u\.?))+$/i, '').trim()
  return schoeneSchreibung(t)
}

/** Händler aus dem Verwendungszweck (PayPal & Co.): „… Ihr Einkauf bei Spotify AB“ → „Spotify“ */
function haendlerAusZweck(zweck: string): string | null {
  const sauber = persoenlichesEntfernen(zweck)
  const m = marke(sauber)
  if (m) return m
  const bei = /(?:ihr einkauf bei|einkauf bei|bestellung bei|zahlung an|kauf bei)\s+([^,;]+)/i.exec(sauber)
  if (bei) return nameBereinigen(bei[1]) || null
  // PayPal: „. Händler, Ihr Einkauf …“ – das erste Stück vor dem Komma
  const erstes = sauber.split(/[,;]/)[0].replace(/^[\s.]+/, '')
  return erstes.length >= 2 ? nameBereinigen(erstes) || null : null
}

/** Titel für Umsätze ohne Gegenseite (Abschluss, Geldautomat …) nach Buchungstext */
const TEXT_TITEL: [RegExp, string][] = [
  [/bargeld|geldautomat|auszahlung/i, 'Bargeld'],
  [/entgelt|abschluss|kontof/i, 'Kontoführung'],
  [/zins/i, 'Zinsen'],
  [/lohn|gehalt|bez[üu]ge/i, 'Gehalt'],
  [/rente/i, 'Rente'],
]

/**
 * Kassensysteme, die ihren Namen vor den des Geschäfts setzen: „SumUp .Bella Italia“, „SQ *Café Mohn“, „ZTL*Kiosk“
 * – der Teil dahinter ist das Geschäft.
 */
const KASSE = /^\s*(?:sumup|sq|square|zettle|ztl|izettle|payone|nexi|concardis|worldline|telecash|vr ?payment|ccv)\s*[*._-]+\s*(.+)$/i

/** „Bella Italia Inh. Mario Rossi“ → das Geschäft steht vor dem Inhaber */
const INHABER = /\s*\b(?:inh(?:\.|aber(?:in)?\b)|inhaber(?:in)?:)/i

/**
 * Name einer Betreiberfirma, der über das Geschäft nichts verrät („Müller Gastro GmbH“, „ABC Systemgastronomie“)
 * – dann lieber den Geschäftsnamen aus dem Verwendungszweck nehmen.
 */
const BETREIBER = /\b(?:gmbh|mbh|ug|kg|ohg|gbr|e\.?\s?k\.?|gastro\w*|systemgastronomie|betriebs\w*|verwaltungs\w*|beteiligungs\w*|holding|catering|handels\w*|vertriebs\w*|service(?:s|gesellschaft)?)\b/i

/** Kartenzahlung im Geschäft – nur dann steht der Geschäftsname im Verwendungszweck */
const KARTENZAHLUNG = /karte|girocard|debit|\bpos\b|kontaktlos|apple ?pay|google ?pay/i

/** Stücke des Verwendungszwecks, die kein Geschäftsname sind */
const KEIN_GESCHAEFT = /^(?:rechnung|beitrag|miete|abo|abonnement|monat|monatsbeitrag|jahresbeitrag|gebühr|gebuehr|zahlung|bestellung|einkauf|lieferung|leistung|januar|februar|märz|maerz|april|mai|juni|juli|august|september|oktober|november|dezember)\b/i

/** Geschäftsname aus dem Verwendungszweck (z. B. bei Kartenzahlungen): das erste brauchbare Stück, das nicht der Firmenname ist */
function geschaeftImZweck(zweck: string, firma: string): string | null {
  const sauber = persoenlichesEntfernen(zweck)
  const m = marke(sauber)
  if (m) return m
  for (const stueck of sauber.split(/\/\/|[,;]/)) {
    const t = stueck.replace(FLOSKELN, ' ').replace(/\s+[A-Z]{2}$/, '').replace(/\s+/g, ' ').trim()
    if ((t.match(/\p{L}/gu)?.length ?? 0) < 3 || KEIN_GESCHAEFT.test(t)) continue
    const kandidat = nameBereinigen(t)
    if (kandidat !== '' && normal(kandidat) !== normal(firma) && !normal(firma).includes(normal(kandidat))) return kuerzen(kandidat, 40)
  }
  return null
}

export interface Bezeichnung {
  titel: string
  /** Name der Gegenseite, wenn die Bezeichnung woanders herkommt (z. B. Betreiberfirma eines Restaurants) – für die Notiz */
  firma: string | null
  /**
   * Kein Name im Umsatz (nur Nummern) – die Bezeichnung ist nur die Art („Kartenzahlung“). Dann wird daraus weder
   * eine Kategorie abgeleitet noch eine Umbenennung für andere Umsätze gelernt.
   */
  allgemein?: boolean
}

/** Hat der Text ein Wort mit mindestens drei Buchstaben? („MO“ aus „MO 4711 0815 …“ hat keins) */
const hatWort = (t: string) => /\p{L}{3}/u.test(t)

/**
 * Nur ein Rest aus Nummern? „12345678 MO“ → nach dem Entfernen der Nummern bleibt „MO“ – das ist kein Name.
 * Kurze Namen ohne Ziffern („BP“, „DM“) bleiben erhalten.
 */
function nurNummernRest(roh: string, bereinigt: string): boolean {
  return !hatWort(bereinigt) && (roh.match(/\d/g)?.length ?? 0) >= 4
}

/** Wertpapier-Erträge im Verwendungszweck: Stichwort und danach der Name des Wertpapiers */
const ERTRAG = /\b(dividendengutschrift|dividende|ertragsgutschrift|ertragsaussch(?:ü|ue)ttung|aussch(?:ü|ue)ttung|ertr(?:ä|ae)gnisgutschrift)\b[\s:./-]*(.*)/i
/** Hier endet der Name des Wertpapiers („SAP SE 10 Stk“, „Apple Inc per 15.11.“) */
const ERTRAG_ENDE = /\s(?:\d|stk\b|st(?:ü|ue)ck\b|per\b|ex-?tag\b|zahltag\b|valuta\b|abrechnung\b|depot\b|nominal\b)|[,;]|\/\//i

/** „Dividende SAP SE ISIN DE0007164600 10 Stk“ → „Dividende SAP“, „Ertragsgutschrift iShares Core MSCI World …“ → „Ausschüttung iShares Core MSCI World“ */
export function ertragTitel(zweck: string): string | null {
  const m = ERTRAG.exec(persoenlichesEntfernen(zweck))
  if (!m) return null
  const art = /^dividende/i.test(m[1]) ? 'Dividende' : 'Ausschüttung'
  const rest = m[2]
  const ende = rest.search(ERTRAG_ENDE)
  const papier = nameBereinigen(ende < 0 ? rest : rest.slice(0, ende))
  return (papier.match(/\p{L}/gu)?.length ?? 0) >= 2 ? `${art} ${kuerzen(papier, 40)}` : art
}

/** Bezeichnung der Buchung – kurz, ohne persönliche Nummern; Namen von Personen bleiben */
export function bezeichnungFuer(u: Pick<Bankumsatz, 'gegenseite' | 'zweck' | 'buchungstext'> & { betrag?: number }): Bezeichnung {
  const nur = (titel: string): Bezeichnung => ({ titel, firma: null })
  // Dividende/Ausschüttung: das Wertpapier ist die Bezeichnung, die auszahlende Bank kommt in die Notiz
  if ((u.betrag ?? 1) > 0) {
    const ertrag = ertragTitel(u.zweck)
    if (ertrag) {
      const bank = u.gegenseite !== '' ? nameBereinigen(u.gegenseite) : ''
      return { titel: ertrag, firma: bank !== '' ? bank : null }
    }
  }
  if (u.gegenseite !== '') {
    const roh = u.gegenseite.split('//')[0]
    // Kassensystem vor dem Geschäftsnamen
    const kasse = KASSE.exec(roh)
    if (kasse) {
      const geschaeft = nameBereinigen(kasse[1])
      if (geschaeft.length >= 2) return nur(geschaeft)
    }
    if (DIENSTLEISTER.test(u.gegenseite)) {
      const h = haendlerAusZweck(u.zweck)
      if (h) return nur(h)
    }
    // „Geschäft Inh. Person“ → Geschäft
    const inhaber = INHABER.exec(roh)
    if (inhaber && inhaber.index > 0) {
      const geschaeft = nameBereinigen(roh.slice(0, inhaber.index))
      if ((geschaeft.match(/\p{L}/gu)?.length ?? 0) >= 3) return nur(geschaeft)
    }
    const name = nameBereinigen(u.gegenseite)
    if (name !== '' && !nurNummernRest(u.gegenseite, name)) {
      // Kartenzahlung bei einer Betreiberfirma ohne Aussage → Geschäftsname aus dem Verwendungszweck, die Firma kommt in die Notiz
      if (KARTENZAHLUNG.test(u.buchungstext) && BETREIBER.test(roh) && !marke(roh)) {
        const geschaeft = geschaeftImZweck(u.zweck, name)
        if (geschaeft) return { titel: geschaeft, firma: name }
      }
      return nur(name)
    }
  }
  // Gutschrift beim Abschluss (z. B. auf dem Tagesgeld) sind Zinsen, keine Kontoführung
  if ((u.betrag ?? 0) > 0 && /abschluss|zins/i.test(`${u.buchungstext} ${u.zweck}`)) return nur('Zinsen')
  for (const [muster, titel] of TEXT_TITEL) if (muster.test(u.buchungstext) || muster.test(u.zweck)) return nur(titel)
  const ausZweck = persoenlichesEntfernen(u.zweck).split(/[,;]/)[0].trim()
  if (ausZweck.length >= 2 && !nurNummernRest(u.zweck, ausZweck)) return nur(kuerzen(ausZweck, 40))
  // Kein Name, nur Nummern (z. B. manche Kartenzahlungen): die Art des Umsatzes („Kartenzahlung“)
  const art = schoeneSchreibung(u.buchungstext.trim())
  return { titel: art !== '' ? art.charAt(0).toUpperCase() + art.slice(1) : 'Bankumsatz', firma: null, allgemein: true }
}

export function titelFuer(u: Pick<Bankumsatz, 'gegenseite' | 'zweck' | 'buchungstext'> & { betrag?: number }): string {
  return bezeichnungFuer(u).titel
}

// MARK: - Notiz (Kerninhalt des Verwendungszwecks)

/** Floskeln ohne Inhalt */
const FLOSKELN = /\b(?:ihr einkauf bei|einkauf bei|vielen dank(?: f[üu]r ihren einkauf)?|danke|thank you|ihre? (?:zahlung|bestellung|rechnung)|lastschrift|kartenzahlung|sepa|basislastschrift|überweisung|ueberweisung|gutschrift|dauerauftrag|zahlung|abbuchung|einzug|bezahlung|online|onlinekauf|kauf|pos|ec|elv|olv|svwz|datum|uhr|vom|am|an|bei|sagt danke)\b/gi

const normal = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

function kuerzen(text: string, max: number): string {
  if (text.length <= max) return text
  const schnitt = text.slice(0, max)
  const leer = schnitt.lastIndexOf(' ')
  return (leer > max / 2 ? schnitt.slice(0, leer) : schnitt).replace(/[\s,.;:/-]+$/, '') + ' …'
}

/**
 * Kerninhalt des Verwendungszwecks für die Notiz: ohne Nummern, Datum, Kartendaten, Floskeln und
 * ohne Wörter, die schon in der Bezeichnung stehen. Leer, wenn nichts Sinnvolles übrig bleibt.
 */
export function notizFuer(zweck: string, titel: string): string {
  let t = persoenlichesEntfernen(zweck)
  // Ortsanhang der Kartenzahlung („Osteria Nova//Berlin/DE“)
  t = t.replace(/\/\/[^/,;]*\/[A-Z]{2}\b/g, ' ').replace(/\/\/\S*/g, ' ')
  if (DIENSTLEISTER.test(t)) t = t.replace(DIENSTLEISTER, ' ')
  t = t.replace(FLOSKELN, ' ')
  // Wörter der Bezeichnung nicht wiederholen
  const titelWoerter = new Set(normal(titel).split(/[^\p{L}\p{N}&]+/u).filter((w) => w.length >= 2))
  t = t.split(/\s+/).filter((w) => !titelWoerter.has(normal(w).replace(/[^\p{L}\p{N}&]/gu, ''))).join(' ')
  // Rechtsformen und Satzzeichen-Reste
  t = t.replace(ZUSAETZE, ' ')
  t = t.replace(/(?:\s*[,.;:/+!?-]\s*){2,}/g, ', ').replace(/\s+([,.;:!?])/g, '$1').replace(/\s+/g, ' ')
  t = t.replace(/^[\s,.;:/+!?-]+|[\s,.;:/+!?-]+$/g, '').trim()
  // Doppelte Stücke („Lieferando.de, Lieferando.de“) und solche, die nur die Bezeichnung wiederholen
  const titelKern = normal(titel).replace(/[^\p{L}\p{N}]/gu, '')
  const gesehen = new Set<string>()
  // (Dezimalkomma „1,25“ trennt nichts)
  t = t.split(/\s*(?:(?<!\d),|,(?!\d))\s*/).filter((stueck) => {
    const kern = normal(stueck).replace(/[^\p{L}\p{N}]/gu, '')
    if (kern === '' || gesehen.has(kern) || (titelKern.length >= 3 && kern.startsWith(titelKern))) return false
    gesehen.add(kern)
    return true
  }).join(', ')
  // Nur Zahlen/Kürzel oder zu kurz → nichts
  if ((t.match(/\p{L}/gu)?.length ?? 0) < 3) return ''
  return kuerzen(t, 80)
}
