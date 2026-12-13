/** Bank-Import: Vorschau – bereinigen, Doppelte und Daueraufträge erkennen */
import {
  anzeigeTitel, istUmbuchung, kontoVon, neueKennung, UMBUCHUNG, type Buchung, type BuchungsTyp, type Dauerauftrag,
  type Zeitpunkt,
} from '../../../daten/modelle'
import { tagesAnfang } from '../../datum'
import { normalisiert, verlaufAus } from '../../vorschlag'
import { artVon, wirkung } from '../../konten'
import { bezeichnungFuer, notizFuer } from '../bereinigen'
import type { BankDatei } from '../sparkasse'
import {
  bankStandardErgaenzen, type BankVorschau, type Bestand, type KontoKontext, NUR_GIRO, type Posten, TAG,
} from './typen'
import { datumKurz, euroKurz, fenster, kategorieFuer, namenJeAuftrag, passtZumAuftrag, vorhandeneZuThema } from './kategorie'
import { depotUmsatz, stueckIn, wertpapierFuer, wertpapiereGelernt } from './depot'
import { alsNormal, alsUmbuchung, namenGelernt, umbuchungenGelernt, umbuchungErkennen } from './umbuchung'

export function bankVorschau(datei: BankDatei, bestand: Bestand, jetzt: Zeitpunkt = Date.now(), ctx: KontoKontext = NUR_GIRO): BankVorschau {
  const { liste: kategorien, neu: neueKategorien } = bankStandardErgaenzen(bestand.kategorien)
  const verlauf = verlaufAus(bestand.buchungen, jetzt)
  const gelernt = umbuchungenGelernt(bestand.buchungen)
  const namen = namenGelernt(bestand.buchungen)
  const wertpapiere = bestand.wertpapiere ?? []
  const papiereGelernt = wertpapiereGelernt(bestand.buchungen)
  const hatDepot = ctx.konten.some((k) => k.art === 'depot' && !k.archiviert)

  // Vorhandene Buchungen zum Abgleich – je betroffenem Konto (Umbuchungen betreffen zwei)
  const vorhanden = new Map<string, Buchung[]>()
  for (const b of bestand.buchungen) {
    for (const k of istUmbuchung(b) ? [kontoVon(b), b.gegenkonto!] : [kontoVon(b)]) {
      const s = `${k}|${tagesAnfang(b.datum)}|${wirkung(b, k)}|${normalisiert(b.titel)}`
      vorhanden.set(s, [...(vorhanden.get(s) ?? []), b])
    }
  }
  const ausAuftraegen = bestand.buchungen.filter((b) => b.dauerauftragID !== null)
  // Suche nur in den Tagen um den Umsatz (statt über alle Buchungen) – gleiche Reihenfolge wie in der Liste
  const auftragsNamen = namenJeAuftrag(bestand.buchungen)
  const auftragsBuchungenUm = tagIndex(ausAuftraegen)
  const buchungenUm = tagIndex(bestand.buchungen)
  /** schon einem Umsatz zugeordnet – je Konto, denn eine Umbuchung erscheint in beiden Kontoauszügen */
  const vergeben = new Set<string>()
  const genutzt = new Set<string>()
  const auftragName = new Map(bestand.auftraege.map((a) => [a.kennung, anzeigeTitel(a)]))
  const auftraegeNach = new Map(bestand.auftraege.map((a) => [a.kennung, a]))
  /** in diesem Import schon als Umbuchung vorgesehen (für die Gegenbuchung im anderen Konto derselben Datei) */
  const importUmbuchungen: Buchung[] = []

  const posten: Posten[] = datei.umsaetze
    .slice()
    .sort((a, b) => a.datum - b.datum)
    .map((u, nr): Posten => {
      const konto = ctx.kontoVon(u)
      const nummern = { konto: u.auftragskonto ?? '', gegen: u.gegenkonto ?? '' }
      const typ: BuchungsTyp = u.betrag < 0 ? 'Ausgabe' : 'Einnahme'
      const erkannt = bezeichnungFuer(u)
      // Ohne Namen („Kartenzahlung“): keine gelernte Umbenennung und keine Kategorie aus früheren gleichnamigen Buchungen
      const titel = erkannt.allgemein ? erkannt.titel : namen.get(normalisiert(erkannt.titel)) ?? erkannt.titel
      const rest = notizFuer(u.zweck, erkannt.titel)
      const notiz = erkannt.firma ? (rest ? `${erkannt.firma} · ${rest}` : erkannt.firma) : rest
      const { kategorie, sicherheit } = kategorieFuer(erkannt.allgemein ? '' : titel, notiz, u.buchungstext, typ, verlauf, kategorien)
      const normal = { typ, kategorie, sicherheit }
      const buchung: Buchung = alsNormal({
        kennung: neueKennung(), titel, betrag: Math.abs(u.betrag), datum: tagesAnfang(u.datum), typ, kategorie, notiz,
        wiederkehrend: false, dauerauftragID: null, bankName: erkannt.allgemein ? null : erkannt.titel,
      }, konto, typ, kategorie)
      const basis = { nr, konto, normal, nummern, bezug: null, neuerAuftrag: null }
      /** Wirkung einer vorhandenen Buchung auf dieses Konto – passt, wenn sie gleich dem Umsatz ist */
      const w = (b: Buchung) => wirkung(b, konto)
      /** Anzeige eines schon eingetragenen Umsatzes: als Umbuchung, wenn er so eingetragen ist */
      const wieVorhanden = (b: Buchung) => (istUmbuchung(b)
        ? alsUmbuchung(buchung, konto, u.betrag < 0, u.betrag < 0 ? b.gegenkonto! : kontoVon(b))
        : buchung)
      const frei = (b: Buchung) => !vergeben.has(`${konto}|${b.kennung}`)
      const belegen = (b: Buchung) => { vergeben.add(`${konto}|${b.kennung}`); genutzt.add(b.kennung) }

      // 1. Genau diese Buchung gibt es schon (z. B. vom letzten Import)
      const gleich = (vorhanden.get(`${konto}|${buchung.datum}|${u.betrag}|${normalisiert(titel)}`) ?? []).find(frei)
      if (gleich) {
        belegen(gleich)
        return { ...basis, buchung: wieVorhanden(gleich), status: 'doppelt', sicherheit, aktiv: false, hinweis: 'Schon vorhanden' }
      }

      // 2. Vom Dauerauftrag schon eingetragen: gleiche Wirkung aufs Konto, bis ±5 Tage –
      //    oder bis zu einem halben Monat, wenn Name oder Kategorie zum Auftrag passen (Abbuchung ein paar Tage später)
      const abstand = (b: Buchung) => Math.abs(tagesAnfang(b.datum) - buchung.datum)
      const naheGenug = (b: Buchung) => abstand(b) <= 5 * TAG
        || (abstand(b) <= fenster(auftraegeNach.get(b.dauerauftragID!)) && passtZumAuftrag(b, buchung, auftragsNamen))
      const naechster = (liste: Buchung[]) => liste.sort((x, y) => abstand(x) - abstand(y))[0]
      // Fenster höchstens 15 Tage (siehe `fenster`) – 16 Kalendertage decken das auch über Zeitumstellungen ab
      const inDerNaehe = auftragsBuchungenUm(buchung.datum, 16)
      const treffer = naechster(inDerNaehe.filter((b) => frei(b) && w(b) === u.betrag && naheGenug(b)))
      if (treffer) {
        belegen(treffer)
        const name = auftragName.get(treffer.dauerauftragID!) ?? anzeigeTitel(treffer)
        return { ...basis, buchung: wieVorhanden(treffer), status: 'dauerauftrag', sicherheit, aktiv: false, hinweis: `Gehört zum Dauerauftrag „${name}“` }
      }

      // 3. Passt zu einem Dauerauftrag, nur der Betrag ist anders (Preiserhöhung, neue Miete …) – gleiches Zeitfenster
      const anders = naechster(inDerNaehe.filter((b) => frei(b) && Math.sign(w(b)) === Math.sign(u.betrag) && w(b) !== u.betrag
        && abstand(b) <= Math.max(5 * TAG, fenster(auftraegeNach.get(b.dauerauftragID!)))
        && passtZumAuftrag(b, buchung, auftragsNamen)))
      const auftrag = anders && bestand.auftraege.find((a) => a.kennung === anders.dauerauftragID)
      if (anders && auftrag) {
        belegen(anders)
        return {
          ...basis, buchung: wieAuftrag(buchung, auftrag), status: 'betrag', sicherheit: 'sicher', aktiv: true,
          hinweis: `Eingetragen waren ${euroKurz(anders.betrag)} am ${datumKurz(anders.datum)}`,
          bezug: { kennung: auftrag.kennung, titel: anzeigeTitel(auftrag), ersetzt: anders.kennung, betragAlt: auftrag.betrag, anpassen: true, automatisch: true },
        }
      }

      // 4. Gleiche Wirkung am selben oder nächsten Tag, aber anderer Name – vielleicht von Hand eingetragen.
      //    Eine schon eingetragene Umbuchung (z. B. vom anderen Konto) darf bis zu 3 Tage abweichen.
      const aehnlich = buchungenUm(buchung.datum, 4).find((b) => frei(b) && w(b) === u.betrag
        && abstand(b) <= (istUmbuchung(b) ? 3 * TAG : TAG))
      if (aehnlich) {
        belegen(aehnlich)
        if (istUmbuchung(aehnlich)) {
          return {
            ...basis, buchung: wieVorhanden(aehnlich),
            status: 'doppelt', sicherheit: 'sicher', aktiv: false,
            hinweis: `Umbuchung „${anzeigeTitel(aehnlich)}“ vom ${datumKurz(aehnlich.datum)} ist schon eingetragen`,
          }
        }
        return {
          ...basis, buchung, status: 'aehnlich', sicherheit, aktiv: false,
          hinweis: `Vielleicht schon eingetragen: „${anzeigeTitel(aehnlich)}“ am ${datumKurz(aehnlich.datum)}`,
        }
      }

      // 5. Umbuchung zwischen eigenen Konten?
      const um = umbuchungErkennen(u, konto, titel, ctx, gelernt)
      if (um) {
        let b = alsUmbuchung(buchung, konto, u.betrag < 0, um.gegen)
        let grund = um.grund
        // Ins oder aus dem Depot: Wertpapier (ISIN, WKN, Name, wie früher, einziges) und Stückzahl
        const depot = [um.gegen, konto].find((k) => artVon(k, ctx.konten) === 'depot')
        if (depot) {
          const wp = wertpapierFuer(u.zweck, erkannt.titel, wertpapiere.filter((w) => w.depot === depot), papiereGelernt)
          if (wp) {
            const stueck = stueckIn(u.zweck)
            b = { ...b, wertpapier: wp.kennung, ...(stueck ? { stueck } : {}) }
            grund += ` · Wertpapier ${wp.grund === 'wie früher' ? 'wie früher' : wp.grund === 'einziges Wertpapier' ? 'ist das einzige im Depot' : `über ${wp.grund === 'Name' ? 'den Namen' : `die ${wp.grund}`} erkannt`}`
          }
        }
        // Gegenbuchung derselben Umbuchung aus dem anderen Konto derselben Datei
        const spiegel = importUmbuchungen.find((x) => kontoVon(x) === kontoVon(b) && x.gegenkonto === b.gegenkonto
          && x.betrag === b.betrag && Math.abs(x.datum - b.datum) <= 3 * TAG)
        if (spiegel) {
          importUmbuchungen.splice(importUmbuchungen.indexOf(spiegel), 1)
          return { ...basis, buchung: b, status: 'doppelt', sicherheit: 'sicher', aktiv: false, hinweis: 'Gegenbuchung – die Umbuchung steht schon beim anderen Konto' }
        }
        importUmbuchungen.push(b)
        return { ...basis, buchung: b, status: 'neu', sicherheit: um.sicherheit, aktiv: true, umbuchungGrund: grund }
      }

      // 6. Broker/Fondsgesellschaft, aber keine Umbuchung: Dividende, Gebühr – oder Kauf ohne Depot in der App
      const depotFall = artVon(konto, ctx.konten) === 'depot' ? null : depotUmsatz(u)
      if (depotFall?.art === 'ertrag' && typ === 'Einnahme') {
        const k = vorhandeneZuThema(kategorien, 'Zinsen & Dividenden', 'Einnahme') ?? kategorie
        const wp = wertpapierFuer(u.zweck, erkannt.titel, wertpapiere, papiereGelernt)
        const b = { ...buchung, kategorie: k, ...(wp ? { wertpapier: wp.kennung } : {}) }
        return { ...basis, normal: { ...normal, kategorie: k, sicherheit: 'sicher' }, buchung: b, status: 'neu', sicherheit: 'sicher', aktiv: true }
      }
      if (depotFall?.art === 'kosten' && typ === 'Ausgabe') {
        const k = vorhandeneZuThema(kategorien, 'Steuern & Gebühren', 'Ausgabe') ?? kategorie
        const b = { ...buchung, kategorie: k }
        return { ...basis, normal: { ...normal, kategorie: k, sicherheit: 'wahrscheinlich' }, buchung: b, status: 'neu', sicherheit: 'wahrscheinlich', aktiv: true }
      }
      if ((depotFall?.art === 'kauf' || depotFall?.art === 'verkauf') && !hatDepot) {
        return {
          ...basis, buchung, status: 'neu', sicherheit: 'pruefen', aktiv: true,
          hinweis: `${depotFall.art === 'kauf' ? 'Wertpapierkauf' : 'Wertpapierverkauf'}${depotFall.anbieter ? ` bei ${depotFall.anbieter}` : ''} erkannt – lege unter „Vermögen“ ein Depot an, dann wird daraus eine Umbuchung, die als „Gespart“ zählt.`,
        }
      }

      return { ...basis, buchung, status: 'neu', sicherheit, aktiv: true }
    })

  const daten = datei.umsaetze.map((u) => u.datum)
  return {
    posten,
    neueKategorien,
    kategorien,
    von: daten.length ? Math.min(...daten) : null,
    bis: daten.length ? Math.max(...daten) : null,
    vorgemerkt: datei.vorgemerkt,
    fremdwaehrung: datei.fremdwaehrung,
    fehlerhafteZeilen: datei.fehlerhafteZeilen,
    inCent: datei.inCent,
    auftraege: bestand.auftraege,
    auftragsBuchungen: ausAuftraegen.filter((b) => !genutzt.has(b.kennung)),
    konten: ctx.konten,
  }
}

/**
 * Buchungen nach Kalendertag: liefert die Buchungen ±`tage` Tage um einen Zeitpunkt – in der Reihenfolge der Liste,
 * damit die Suche dieselben Treffer findet wie ein Durchlauf über alle.
 */
function tagIndex(liste: readonly Buchung[]): (um: Zeitpunkt, tage: number) => Buchung[] {
  const nachTag = new Map<number, number[]>()
  liste.forEach((b, i) => {
    const t = tagesAnfang(b.datum)
    const pos = nachTag.get(t)
    if (pos) pos.push(i)
    else nachTag.set(t, [i])
  })
  return (um, tage) => {
    const d = new Date(um)
    const pos: number[] = []
    for (let k = -tage; k <= tage; k++) {
      const p = nachTag.get(new Date(d.getFullYear(), d.getMonth(), d.getDate() + k).getTime())
      if (p) pos.push(...p)
    }
    return pos.sort((a, b) => a - b).map((i) => liste[i])
  }
}

/** Buchung bekommt Kategorie (bzw. bei Umbuchungs-Aufträgen die Konten) des Dauerauftrags */
export function wieAuftrag(b: Buchung, a: Dauerauftrag): Buchung {
  if (!istUmbuchung(a)) return { ...b, kategorie: a.kategorie }
  const { konto: _k, gegenkonto: _g, ...rest } = b
  return { ...rest, typ: 'Ausgabe', kategorie: UMBUCHUNG, ...(a.konto ? { konto: a.konto } : {}), gegenkonto: a.gegenkonto }
}
