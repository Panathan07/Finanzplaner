import { useMemo, useState } from 'react'
import { ChartLine, Repeat } from 'lucide-react'
import { GIROKONTO, istUmbuchung, type BuchungsTyp, type Einheit, type Konto, type Zeitpunkt } from '../../daten/modelle'
import type { Bestand } from '../../daten/modelle'
import { euro, type Cent } from '../../logik/geld'
import { einheitText, passendeVorlage, rhythmusVorlagen } from '../../logik/planer'
import { kontoListe, kontoName, neuesKonto } from '../../logik/konten'
import { nummerKurz, nummerNormal } from '../../logik/bank/erkennung'
import type { BankDatei } from '../../logik/bank/sparkasse'
import {
  aboMoeglich, auftragZuordnen, auszuege, bankVorschau, gleicheArt, istAboKategorie, neuenAuftragSetzen, passendeAuftraege,
  startWahl, umbuchungGegen, titelSetzen, umbuchungSetzen, umbuchungsZiele, wertpapierAuswahl, wertpapierSetzen,
  type BankVorschau, type KontoKontext, type NeuerAuftrag, type Posten, type Sicherheit, type Status,
} from '../../logik/bank/zuordnen'
import { KategorieSymbol, symbolFuer } from '../../komponenten/KategorieSymbol'
import { Feld, Schalter } from '../../komponenten/Felder'
import { BetragFeld } from '../../komponenten/Eingaben'
import { standAusText } from '../vermoegen/KontoFormular'
import { Sektion } from '../../komponenten/Liste'
import { Sheet } from '../../komponenten/Sheet'
import { useTeile } from '../../daten/DatenKontext'
import { NEUE_KATEGORIE, NeueKategorie } from '../monat/KategorieAuswahl'

const tagKurz = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' })
const datumKurz = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
const monatLang = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' })

const SICHERHEIT: Record<Sicherheit, string> = { sicher: 'sicher', wahrscheinlich: 'wahrscheinlich', pruefen: 'bitte prüfen' }
const STATUS: Record<Exclude<Status, 'neu'>, string> = {
  doppelt: 'schon vorhanden', dauerauftrag: 'Dauerauftrag', betrag: 'neuer Betrag', aehnlich: 'ähnlich',
}
const EINHEITEN: Einheit[] = ['tage', 'wochen', 'monate', 'jahre']
const RHYTHMEN = rhythmusVorlagen.filter((v) => v.id !== 'nie')

/** Was beim Übernehmen außer den Posten noch zu tun ist */
export interface BankAuswahl {
  vorschau: BankVorschau
  posten: Posten[]
  /** beim Import neu angelegte Konten (nur benutzte) */
  neueKonten: Konto[]
  /** Auftragskonto → eigenes Konto: die Nummer wird (als Hash) gemerkt */
  zuordnung: { nummer: string; kennung: string }[]
  /** „Stand laut Bank heute“ */
  staende: { kennung: string; stand: Cent }[]
}

/** „1.234,56“ oder „-12,30“ → Cent; leer/ungültig → null */
function standMitVorzeichen(text: string): Cent | null {
  const t = text.trim()
  const minus = /^[-−]/.test(t)
  const wert = standAusText(t.replace(/^[-−]\s*/, ''))
  return wert === null ? null : minus ? -wert : wert
}

/**
 * Vorschau eines Sparkasse-Exports: Konto je Auszug wählen, jede Zeile an-/abwählbar, Kategorie bzw. Umbuchung änderbar.
 * Eine geänderte Kategorie gilt für alle Zeilen mit derselben Bezeichnung.
 */
export function BankImportAnsicht({ datei, treffer, bestand, jetzt, schliessen, uebernehmen }: {
  datei: BankDatei
  /** wiedererkannte Kontonummern (nur im Speicher) → eigenes Konto */
  treffer: ReadonlyMap<string, string>
  /** Stand beim Öffnen – damit ein Abgleich im Hintergrund die Auswahl nicht zurücksetzt */
  bestand: Bestand
  jetzt: Zeitpunkt
  schliessen: () => void
  uebernehmen: (auswahl: BankAuswahl) => void
}) {
  // Konten der Datei: Vorauswahl und mögliche neue Tagesgeld-Konten
  const [liste] = useState(() => auszuege(datei, treffer))
  const [wahl, setWahl] = useState(() => startWahl(liste, bestand.konten))
  const [neue] = useState(() => new Map(liste.map((a) => [a.nummer, neuesKonto('tagesgeld', undefined, jetzt)])))
  const [standTexte, setStandTexte] = useState<Record<string, string>>({})
  const vorhanden = useMemo(() => kontoListe(bestand.konten).filter((k) => !k.archiviert && k.art !== 'bar'), [bestand.konten])

  const ctx = useMemo((): KontoKontext => {
    const tagesgeld = bestand.konten.filter((k) => k.art === 'tagesgeld').length
    const neuGewaehlt = liste.filter((a) => wahl.get(a.nummer) === null).map((a, i) => {
      const n = tagesgeld + i + 1
      return { ...neue.get(a.nummer)!, name: n === 1 ? 'Tagesgeld' : `Tagesgeld ${n}` }
    })
    const kennungVon = (nummer: string) => wahl.get(nummer) ?? neue.get(nummer)?.kennung ?? GIROKONTO
    const eigene = new Map(treffer)
    for (const a of liste) if (a.nummer !== '') eigene.set(a.nummer, kennungVon(a.nummer))
    return {
      konten: [...kontoListe(bestand.konten), ...neuGewaehlt],
      eigene,
      kontoVon: (u) => kennungVon(nummerNormal(u.auftragskonto ?? '')),
    }
  }, [wahl, liste, neue, treffer, bestand.konten])

  const vorschau = useMemo(() => bankVorschau(datei, bestand, jetzt, ctx), [datei, bestand, jetzt, ctx])
  const [basis, setBasis] = useState(vorschau)
  const [posten, setPosten] = useState(vorschau.posten)
  const [nurPruefen, setNurPruefen] = useState(false)
  /** Posten, bei denen „Eigener Rhythmus …“ gewählt ist (Felder bleiben sichtbar) */
  const [eigen, setEigen] = useState<Set<number>>(new Set())
  // Andere Kontowahl → Vorschau neu (Änderungen an einzelnen Zeilen gehen dabei verloren)
  if (basis !== vorschau) {
    setBasis(vorschau)
    setPosten(vorschau.posten)
    setEigen(new Set())
  }

  const kontoZeigen = ctx.konten.length > 1 || liste.some((a) => a.nummer !== '')
  const doppelteWahl = new Set(liste.map((a) => wahl.get(a.nummer) ?? a.nummer)).size < liste.length

  function fertig() {
    const kennung = (nummer: string) => wahl.get(nummer) ?? neue.get(nummer)!.kennung
    const zuordnung = liste.filter((a) => a.nummer !== '').map((a) => ({ nummer: a.nummer, kennung: kennung(a.nummer) }))
    const staende = liste.flatMap((a) => {
      const stand = standMitVorzeichen(standTexte[a.nummer] ?? '')
      return stand === null ? [] : [{ kennung: kennung(a.nummer), stand }]
    })
    const neueKonten = ctx.konten.filter((k) => [...neue.values()].some((n) => n.kennung === k.kennung))
    uebernehmen({ vorschau, posten, neueKonten, zuordnung, staende })
  }

  const aktiv = posten.filter((p) => p.aktiv).length
  const zaehlen = (s: Status) => posten.filter((p) => p.status === s).length
  const zuPruefen = posten.filter((p) => p.aktiv && p.sicherheit === 'pruefen').length

  const umbuchungen = posten.filter((p) => p.aktiv && istUmbuchung(p.buchung)).length
  const zusammenfassung = [
    vorschau.von !== null && vorschau.bis !== null ? `${datumKurz.format(vorschau.von)} – ${datumKurz.format(vorschau.bis)}` : null,
    `${posten.length} Umsätze gelesen`,
    zaehlen('neu') > 0 ? `${zaehlen('neu')} neu` : null,
    zaehlen('doppelt') > 0 ? `${zaehlen('doppelt')} schon vorhanden` : null,
    zaehlen('dauerauftrag') > 0 ? `${zaehlen('dauerauftrag')} über Dauerauftrag eingetragen` : null,
    zaehlen('betrag') > 0 ? `${zaehlen('betrag')} Dauerauftrag mit neuem Betrag` : null,
    zaehlen('aehnlich') > 0 ? `${zaehlen('aehnlich')} ähnlich – bitte ansehen` : null,
    umbuchungen > 0 ? `${umbuchungen} Umbuchung${umbuchungen === 1 ? '' : 'en'} zwischen deinen Konten` : null,
  ].filter(Boolean).join(' · ')

  const hinweise: string[] = []
  if (vorschau.neueKategorien.length > 0) {
    hinweise.push(`Neu angelegt werden die Kategorien ${vorschau.neueKategorien.map((k) => `„${k.name}“`).join(', ')}.`)
  }
  if (vorschau.inCent) hinweise.push('Die Beträge stehen in dieser Datei in Cent (z. B. „-4567“) und werden entsprechend umgerechnet (−45,67 €).')
  if (vorschau.vorgemerkt > 0) hinweise.push(`${vorschau.vorgemerkt} vorgemerkte Umsätze ausgelassen (kommen beim nächsten Export gebucht).`)
  if (vorschau.fremdwaehrung > 0) hinweise.push(`${vorschau.fremdwaehrung} Umsätze in fremder Währung ausgelassen.`)
  if (vorschau.fehlerhafteZeilen.length > 0) hinweise.push(`Nicht lesbar: Zeile ${vorschau.fehlerhafteZeilen.slice(0, 10).join(', ')}${vorschau.fehlerhafteZeilen.length > 10 ? ' …' : ''}.`)
  hinweise.push('Bezeichnung antippen, um sie zu ändern – die App merkt sich das für diese Gegenseite und benennt sie beim nächsten Import gleich so.')
  hinweise.push('Kontonummern, IBAN, BIC, Referenzen und Kartendaten werden nicht übernommen. Damit deine Konten beim nächsten Mal wiedererkannt werden, merkt sich die App nur einen verschlüsselten Fingerabdruck der Nummer.')

  // Nach Monat gruppiert, neueste zuerst
  const gruppen = useMemo(() => {
    const sichtbar = nurPruefen ? posten.filter((p) => p.sicherheit === 'pruefen' || p.status === 'aehnlich' || p.status === 'betrag') : posten
    const map = new Map<string, Posten[]>()
    for (const p of [...sichtbar].reverse()) {
      const d = new Date(p.buchung.datum)
      const schluessel = `${d.getFullYear()}-${d.getMonth()}`
      const liste = map.get(schluessel) ?? []
      liste.push(p)
      map.set(schluessel, liste)
    }
    return [...map.values()]
  }, [posten, nurPruefen])

  function umschalten(nr: number) {
    setPosten((alt) => alt.map((p) => (p.nr === nr ? { ...p, aktiv: !p.aktiv } : p)))
  }

  /**
   * Neue Kategorie für diese Zeile und alle mit derselben Bezeichnung (und demselben Typ).
   * Eine von Hand gewählte Zuordnung zu einem Dauerauftrag anderer Kategorie fällt weg, ebenso „Dauerauftrag anlegen“ außerhalb von Abos.
   */
  function kategorieSetzen(ziel: Posten, wert: string) {
    // Umbuchung mit einem eigenen Konto („u:Kennung“)
    if (wert.startsWith('u:')) { setPosten((alt) => umbuchungSetzen(alt, ziel.nr, wert.slice(2))); return }
    const kategorie = wert
    setPosten((alt) => (istUmbuchung(ziel.buchung) ? umbuchungSetzen(alt, ziel.nr, null) : alt).map((p) => {
      if (p.nr !== ziel.nr && (!gleicheArt(p, ziel) || istUmbuchung(p.buchung))) return p
      if (p.bezug?.automatisch) return p
      const auftrag = p.bezug && vorschau.auftraege.find((a) => a.kennung === p.bezug!.kennung)
      return {
        ...p,
        sicherheit: 'sicher',
        normal: { ...p.normal, kategorie, sicherheit: 'sicher' },
        buchung: { ...p.buchung, kategorie },
        bezug: auftrag && auftrag.kategorie === kategorie ? p.bezug : null,
        neuerAuftrag: istAboKategorie(kategorie) ? p.neuerAuftrag : null,
      }
    }))
  }

  function anpassenSetzen(nr: number, an: boolean) {
    setPosten((alt) => alt.map((p) => (p.nr === nr && p.bezug ? { ...p, bezug: { ...p.bezug, anpassen: an } } : p)))
  }

  function rhythmusWaehlen(p: Posten, id: string) {
    const vorlage = RHYTHMEN.find((v) => v.id === id)
    if (!vorlage) return
    setEigen((alt) => {
      const neu = new Set(alt)
      if (vorlage.werte) neu.delete(p.nr); else neu.add(p.nr)
      return neu
    })
    if (vorlage.werte) neuenAuftrag(p, { intervall: vorlage.werte[0], einheit: vorlage.werte[1] })
  }

  function neuenAuftrag(p: Posten, r: NeuerAuftrag | 'schaetzen' | null) {
    setPosten((alt) => neuenAuftragSetzen(vorschau, alt, p.nr, r))
  }

  // Kategorien der Vorschau plus die, die während des Imports angelegt wurden (sind schon gespeichert)
  const { kategorien: gespeicherte } = useTeile('kategorien')
  const kategorien = useMemo(() => [
    ...vorschau.kategorien,
    ...gespeicherte.filter((k) => !vorschau.kategorien.some((x) => x.typ === k.typ && x.name === k.name)),
  ], [vorschau.kategorien, gespeicherte])
  const optionen = (t: BuchungsTyp) => kategorien.filter((k) => k.typ === t).map((k) => k.name)
  /** Zeile, für die gerade eine neue Kategorie angelegt wird */
  const [neuFuer, setNeuFuer] = useState<Posten | null>(null)

  return (
    <Sheet
      titel="Kontoauszug"
      offen
      schliessen={schliessen}
      aktion={{ text: 'Übernehmen', deaktiviert: aktiv === 0, ausfuehren: fertig }}
    >
      <div className="daten bank">
        {kontoZeigen && (
          <Sektion
            titel={liste.length > 1 ? 'Konten im Auszug' : 'Konto'}
            fuss={`${doppelteWahl ? 'Zwei Auszüge sind demselben Konto zugeordnet – bitte prüfen. ' : ''}Ein neues Konto wird beim Übernehmen angelegt. Der Stand laut Bank ist freiwillig – damit stimmt der Kontostand in „Vermögen“ sofort.`}
          >
            {liste.map((a) => {
              const gewaehlt = wahl.get(a.nummer) ?? null
              return (
                <div key={a.nummer} className="bank-konto">
                  <div className="zeile">
                    <div className="wachsen">
                      <div>{a.nummer === '' ? 'Umsätze' : `Auszug ${nummerKurz(a.nummer)}`}</div>
                      <div className="klein zweit">
                        {a.anzahl} {a.anzahl === 1 ? 'Umsatz' : 'Umsätze'}
                        {a.erkannt ? (gewaehlt === a.erkannt ? ' · erkannt ✓' : ` · erkannt war „${kontoName(a.erkannt, ctx.konten)}“`) : ''}
                      </div>
                    </div>
                    <select
                      className="bank-konto-wahl"
                      aria-label="Konto des Auszugs"
                      value={gewaehlt ?? 'neu'}
                      onChange={(e) => setWahl((alt) => new Map(alt).set(a.nummer, e.target.value === 'neu' ? null : e.target.value))}
                    >
                      {vorhanden.map((k) => <option key={k.kennung} value={k.kennung}>{k.name}</option>)}
                      <option value="neu">Neues Tagesgeld-Konto</option>
                    </select>
                  </div>
                  <Feld titel="Stand laut Bank heute">
                    <BetragFeld
                      wert={standTexte[a.nummer] ?? ''} setzen={(t) => setStandTexte((alt) => ({ ...alt, [a.nummer]: t }))}
                      label="Stand laut Bank" art="vorzeichen" placeholder="optional"
                    />
                  </Feld>
                </div>
              )
            })}
          </Sektion>
        )}

        <Sektion fuss={hinweise.join('\n')}>
          <div className="zeile klein-text">{zusammenfassung}</div>
          <Schalter titel={`Nur „bitte prüfen“ zeigen${zuPruefen > 0 ? ` (${zuPruefen})` : ''}`} an={nurPruefen} setzen={setNurPruefen} />
        </Sektion>

        {gruppen.length === 0 && (
          <Sektion><div className="zeile zweit">Nichts zu prüfen.</div></Sektion>
        )}

        {gruppen.map((liste) => (
          <Sektion key={liste[0].nr} titel={monatLang.format(liste[0].buchung.datum)}>
            {liste.map((p) => {
              const b = p.buchung
              const kat = symbolFuer(kategorien, b)
              const gegen = umbuchungGegen(p)
              const typ = p.normal.typ
              const opt = optionen(typ)
              if (!gegen && !opt.includes(b.kategorie)) opt.push(b.kategorie)
              const ziele = p.status === 'neu' || p.status === 'aehnlich' || gegen ? umbuchungsZiele(vorschau, p) : []
              const papiere = p.status === 'neu' ? wertpapierAuswahl(p, ctx.konten, bestand.wertpapiere) : []
              return (
                <div key={p.nr} className={`zeile bank-zeile${p.aktiv ? '' : ' bank-aus'}`}>
                  <input
                    type="checkbox"
                    className="bank-haken"
                    checked={p.aktiv}
                    onChange={() => umschalten(p.nr)}
                    aria-label={`${b.titel} übernehmen`}
                  />
                  <div className="bank-mitte">
                    <div className="bank-oben">
                      {p.status === 'neu' || p.status === 'aehnlich' ? (
                        <input
                          key={b.titel}
                          className="bank-titel bank-titel-feld"
                          defaultValue={b.titel}
                          aria-label="Bezeichnung"
                          title="Antippen zum Umbenennen – wird für diese Gegenseite gemerkt"
                          enterKeyHint="done"
                          onBlur={(e) => {
                            if (e.target.value.trim() === '') e.target.value = b.titel
                            else if (e.target.value.trim() !== b.titel) setPosten((alt) => titelSetzen(alt, p.nr, e.target.value))
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') e.currentTarget.blur()
                            if (e.key === 'Escape') { e.currentTarget.value = b.titel; e.currentTarget.blur() }
                          }}
                        />
                      ) : <span className="bank-titel">{b.titel}</span>}
                      <span className={`bank-betrag ${typ === 'Einnahme' ? 'bank-plus' : ''}`}>
                        {typ === 'Einnahme' ? '+' : '−'}{euro(b.betrag)}
                      </span>
                    </div>
                    <div className="bank-unter">
                      {tagKurz.format(b.datum)}
                      {ctx.konten.length > 1 && liste.length > 1 ? ` · ${kontoName(p.konto, ctx.konten)}` : ''}
                      {b.notiz ? ` · ${b.notiz}` : ''}
                    </div>
                    <div className="bank-kategorie">
                      <KategorieSymbol kategorie={kat} groesse={22} />
                      <select value={gegen ? `u:${gegen}` : b.kategorie} aria-label="Kategorie" onChange={(e) => { if (e.target.value === NEUE_KATEGORIE) setNeuFuer(p); else kategorieSetzen(p, e.target.value) }}>
                        <optgroup label={typ === 'Einnahme' ? 'Einnahme' : 'Ausgabe'}>
                          {opt.map((k) => <option key={k} value={k}>{k}</option>)}
                        </optgroup>
                        {ziele.length > 0 && (
                          <optgroup label="Umbuchung zwischen deinen Konten">
                            {ziele.map((k) => (
                              <option key={k.kennung} value={`u:${k.kennung}`}>
                                {typ === 'Ausgabe' ? `Umbuchung → ${k.name}` : `Umbuchung ← ${k.name}`}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        <option disabled>──────────</option>
                        <option value={NEUE_KATEGORIE}>Neue Kategorie …</option>
                      </select>
                      {p.status === 'neu'
                        ? <span className={`marke bank-${p.sicherheit}`}>{SICHERHEIT[p.sicherheit]}</span>
                        : <span className={`marke bank-${p.status}`}>{STATUS[p.status]}</span>}
                    </div>
                    {papiere.length > 0 && (
                      <div className="bank-kategorie bank-wertpapier">
                        <span className="bank-wertpapier-symbol" aria-hidden="true"><ChartLine size={14} /></span>
                        <select
                          value={b.wertpapier ?? ''}
                          aria-label="Wertpapier"
                          onChange={(e) => setPosten((alt) => wertpapierSetzen(alt, p.nr, e.target.value || null))}
                        >
                          <option value="">Ohne Wertpapier</option>
                          {papiere.map((w) => <option key={w.kennung} value={w.kennung}>{w.name}</option>)}
                        </select>
                      </div>
                    )}
                    {p.hinweis && <div className="bank-hinweis">{p.hinweis}</div>}
                    {gegen && p.umbuchungGrund && <div className="bank-hinweis">Umbuchung erkannt: {p.umbuchungGrund}</div>}
                    <AuftragsTeil
                      p={p}
                      vorschau={vorschau}
                      eigen={eigen.has(p.nr)}
                      zuordnen={(k) => setPosten((alt) => auftragZuordnen(vorschau, alt, p.nr, k))}
                      anpassen={(an) => anpassenSetzen(p.nr, an)}
                      neuerAuftrag={(r) => neuenAuftrag(p, r)}
                      rhythmus={(id) => rhythmusWaehlen(p, id)}
                    />
                  </div>
                </div>
              )
            })}
          </Sektion>
        ))}
      </div>
      {neuFuer && (
        <NeueKategorie
          typ={neuFuer.normal.typ}
          vorhanden={kategorien}
          schliessen={() => setNeuFuer(null)}
          angelegt={(name) => { kategorieSetzen(neuFuer, name); setNeuFuer(null) }}
        />
      )}
    </Sheet>
  )
}

/** Dauerauftrag: neuer Betrag, von Hand zuordnen oder (bei Abos) neu anlegen */
function AuftragsTeil({ p, vorschau, eigen, zuordnen, anpassen, neuerAuftrag, rhythmus }: {
  p: Posten
  vorschau: BankVorschau
  eigen: boolean
  zuordnen: (kennung: string | null) => void
  anpassen: (an: boolean) => void
  neuerAuftrag: (r: NeuerAuftrag | 'schaetzen' | null) => void
  rhythmus: (id: string) => void
}) {
  const b = p.buchung
  const passende = passendeAuftraege(vorschau, p)
  const abo = aboMoeglich(vorschau, p) || p.neuerAuftrag !== null
  const anders = p.bezug !== null && p.bezug.betragAlt !== b.betrag
  if (!p.bezug && passende.length === 0 && !abo) return null

  return (
    <div className="bank-auftrag">
      {p.bezug?.automatisch && (
        <div className="bank-auftrag-zeile"><Repeat size={14} /> Dauerauftrag „{p.bezug.titel}“</div>
      )}
      {passende.length > 0 && (
        <div className="bank-auftrag-zeile">
          <Repeat size={14} />
          <select value={p.bezug?.kennung ?? ''} aria-label="Dauerauftrag zuordnen" onChange={(e) => zuordnen(e.target.value || null)}>
            <option value="">Keinem Dauerauftrag zuordnen</option>
            {passende.map((a) => <option key={a.kennung} value={a.kennung}>Zu Dauerauftrag „{a.titel || a.kategorie}“</option>)}
          </select>
        </div>
      )}
      {p.bezug && !p.bezug.automatisch && (
        <div className="bank-auftrag-info">
          {p.bezug.ersetzt ? 'Ersetzt den eingetragenen Termin des Dauerauftrags.' : 'Kommt als zusätzliche Buchung zum Dauerauftrag.'}
        </div>
      )}
      {anders && p.bezug && (
        <label className="bank-auftrag-zeile bank-anpassen">
          <input type="checkbox" checked={p.bezug.anpassen} disabled={!p.aktiv} onChange={(e) => anpassen(e.target.checked)} />
          <span>Betrag des Dauerauftrags ändern: <s>{euro(p.bezug.betragAlt)}</s> → <strong>{euro(b.betrag)}</strong></span>
        </label>
      )}
      {abo && (
        <label className="bank-auftrag-zeile bank-anpassen">
          <input type="checkbox" checked={p.neuerAuftrag !== null} onChange={(e) => neuerAuftrag(e.target.checked ? 'schaetzen' : null)} />
          <span>Als neuen Dauerauftrag anlegen</span>
        </label>
      )}
      {p.neuerAuftrag && (
        <div className="bank-auftrag-zeile bank-rhythmus">
          <select
            value={eigen ? 'eigener' : passendeVorlage(p.neuerAuftrag.intervall, p.neuerAuftrag.einheit)}
            aria-label="Rhythmus"
            onChange={(e) => rhythmus(e.target.value)}
          >
            {RHYTHMEN.map((v) => <option key={v.id} value={v.id}>{v.titel}</option>)}
          </select>
          {(eigen || passendeVorlage(p.neuerAuftrag.intervall, p.neuerAuftrag.einheit) === 'eigener') && (
            <>
              <span>alle</span>
              <input
                type="number" min={1} max={999} inputMode="numeric" aria-label="Abstand"
                value={p.neuerAuftrag.intervall}
                onChange={(e) => neuerAuftrag({ ...p.neuerAuftrag!, intervall: Math.max(1, Math.min(999, Number(e.target.value) || 1)) })}
              />
              <select
                value={p.neuerAuftrag.einheit} aria-label="Einheit"
                onChange={(e) => neuerAuftrag({ ...p.neuerAuftrag!, einheit: e.target.value as Einheit })}
              >
                {EINHEITEN.map((x) => <option key={x} value={x}>{einheitText[x][p.neuerAuftrag!.intervall === 1 ? 0 : 1]}</option>)}
              </select>
            </>
          )}
        </div>
      )}
    </div>
  )
}
