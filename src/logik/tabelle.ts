/**
 * Formatierte Tabellen-Dateien schreiben: Excel (.xlsx) und LibreOffice Calc (.ods).
 * Beide Formate entstehen aus demselben einfachen Modell (Blätter → Zeilen → Zellen).
 */
import type { Zeitpunkt } from '../daten/modelle'
import { zip } from './zip'

/** datum: 03.11.2025 · tag: 03.11. */
export type Format = 'text' | 'datum' | 'tag' | 'euro' | 'zahl' | 'prozent'
export type Farbe = 'rot' | 'gruen' | 'grau'
/** kopf: Spaltenüberschrift · abschnitt: Zwischenüberschrift · summe: Summenzeile */
export type Art = 'normal' | 'kopf' | 'abschnitt' | 'summe'

export interface Zelle {
  /** Text, Zahl (Euro in Euro, Prozent als Anteil 0…1) oder Zeitpunkt bei Format „datum“ */
  wert: string | number
  format?: Format
  fett?: boolean
  farbe?: Farbe
  art?: Art
  /** rechtsbündig (Zahlen sind es ohnehin) */
  rechts?: boolean
  /** über so viele Spalten verbunden (die folgenden Zellen der Zeile bleiben null) */
  spalten?: number
}

export interface Blatt {
  name: string
  /** Spaltenbreiten in Zeichen */
  breiten: number[]
  zeilen: (Zelle | null)[][]
  /** so viele Zeilen oben bleiben beim Rollen stehen */
  fixiert?: number
  /** Filter-Knöpfe in der ersten Zeile */
  filter?: boolean
  /** beim Drucken auf Seitenbreite verkleinern (Standard: ja) */
  einpassen?: boolean
  /** Spalten, mit denen beim Drucken eine neue Seite beginnt */
  seitenUmbrueche?: number[]
}

export const XLSX_TYP = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
export const ODS_TYP = 'application/vnd.oasis.opendocument.spreadsheet'

const FARBEN: Record<Farbe, string> = { rot: 'C62828', gruen: '2E7D32', grau: '7F7F7F' }
const KOPF_GRUND = '2F5597'
const KOPF_TEXT = 'FFFFFF'
const ABSCHNITT_GRUND = 'DCE6F2'
const SUMME_GRUND = 'EEF2F8'
const LINIE = '8EA9DB'

function xml(text: string): string {
  return text
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    // in XML 1.0 verbotene Steuerzeichen entfernen
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
}

/** A, B, … Z, AA … */
function spaltenName(i: number): string {
  let s = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

function tagTeile(t: Zeitpunkt): [number, number, number] {
  const d = new Date(t)
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()]
}

const zwei = (n: number) => String(n).padStart(2, '0')

/** Stil einer Zelle als Schlüssel – gleiche Schlüssel teilen sich einen Stil in der Datei */
interface Stil { format: Format; fett: boolean; farbe: Farbe | null; art: Art; rechts: boolean }

function stilVon(z: Zelle): Stil {
  const art = z.art ?? 'normal'
  return {
    format: z.format ?? (typeof z.wert === 'number' ? 'zahl' : 'text'),
    fett: z.fett ?? (art !== 'normal'),
    farbe: z.farbe ?? null,
    art,
    rechts: z.rechts ?? false,
  }
}

const stilSchluessel = (s: Stil) => `${s.format}|${s.fett}|${s.farbe}|${s.art}|${s.rechts}`

function stileSammeln(blaetter: Blatt[]): Map<string, { nr: number; stil: Stil }> {
  const stile = new Map<string, { nr: number; stil: Stil }>()
  for (const b of blaetter) {
    for (const zeile of b.zeilen) {
      for (const z of zeile) {
        if (!z) continue
        const s = stilVon(z)
        const k = stilSchluessel(s)
        if (!stile.has(k)) stile.set(k, { nr: stile.size, stil: s })
      }
    }
  }
  return stile
}

// MARK: - Excel (.xlsx)

function xlsxStile(stile: Map<string, { nr: number; stil: Stil }>): { xml: string; index: (s: Stil) => number } {
  const zahlFormat: Record<Format, number> = { text: 49, datum: 164, tag: 167, euro: 165, zahl: 3, prozent: 166 }

  const schriften: string[] = []
  const schriftNr = new Map<string, number>()
  const schrift = (fett: boolean, farbe: string | null) => {
    const k = `${fett}|${farbe}`
    if (!schriftNr.has(k)) {
      schriftNr.set(k, schriften.length)
      schriften.push(`<font>${fett ? '<b/>' : ''}<sz val="11"/>${farbe ? `<color rgb="FF${farbe}"/>` : ''}<name val="Calibri"/><family val="2"/></font>`)
    }
    return schriftNr.get(k)!
  }
  schrift(false, null)

  const fuellungen = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>']
  const fuellung = (farbe: string) => {
    fuellungen.push(`<fill><patternFill patternType="solid"><fgColor rgb="FF${farbe}"/><bgColor indexed="64"/></patternFill></fill>`)
    return fuellungen.length - 1
  }
  const grund: Record<Art, number> = { normal: 0, kopf: fuellung(KOPF_GRUND), abschnitt: fuellung(ABSCHNITT_GRUND), summe: fuellung(SUMME_GRUND) }

  const raender = [
    '<border><left/><right/><top/><bottom/><diagonal/></border>',
    `<border><left/><right/><top style="thin"><color rgb="FF${LINIE}"/></top><bottom/><diagonal/></border>`,
  ]
  const rand: Record<Art, number> = { normal: 0, kopf: 0, abschnitt: 0, summe: 1 }

  const xfs: string[] = []
  const nr = new Map<string, number>()
  for (const { stil } of [...stile.values()].sort((a, b) => a.nr - b.nr)) {
    const farbe = stil.art === 'kopf' ? KOPF_TEXT : stil.farbe ? FARBEN[stil.farbe] : null
    const f = schrift(stil.fett, farbe)
    const zahl = stil.format !== 'text' || stil.rechts
    // Einzug, damit Spalten nicht aneinanderkleben
    const ausrichtung = `<alignment horizontal="${zahl ? 'right' : 'left'}" vertical="center" indent="1"/>`
    nr.set(stilSchluessel(stil), xfs.length + 1)
    xfs.push(
      `<xf numFmtId="${zahlFormat[stil.format]}" fontId="${f}" fillId="${grund[stil.art]}" borderId="${rand[stil.art]}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${ausrichtung}</xf>`,
    )
  }

  const text = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="4"><numFmt numFmtId="167" formatCode="dd.mm."/><numFmt numFmtId="164" formatCode="dd.mm.yyyy"/><numFmt numFmtId="165" formatCode="#,##0.00\\ &quot;€&quot;;\\-#,##0.00\\ &quot;€&quot;"/><numFmt numFmtId="166" formatCode="0.0%"/></numFmts>
<fonts count="${schriften.length}">${schriften.join('')}</fonts>
<fills count="${fuellungen.length}">${fuellungen.join('')}</fills>
<borders count="${raender.length}">${raender.join('')}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${xfs.length + 1}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${xfs.join('')}</cellXfs>
<cellStyles count="1"><cellStyle name="Standard" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`
  return { xml: text, index: (s) => nr.get(stilSchluessel(s))! }
}

/** Excel zählt Tage ab dem 30.12.1899 */
function excelDatum(t: Zeitpunkt): number {
  const [j, m, d] = tagTeile(t)
  return Math.round((Date.UTC(j, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000)
}

function xlsxBlatt(b: Blatt, erstes: boolean, stilNr: (s: Stil) => number): string {
  const fix = b.fixiert ?? 0
  const ansicht = fix > 0
    ? `<sheetView workbookViewId="0"${erstes ? ' tabSelected="1"' : ''}><pane ySplit="${fix}" topLeftCell="A${fix + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${fix + 1}" sqref="A${fix + 1}"/></sheetView>`
    : `<sheetView workbookViewId="0"${erstes ? ' tabSelected="1"' : ''}/>`
  const spalten = b.breiten.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w + 2}" customWidth="1"/>`).join('')

  const verbunden: string[] = []
  const zeilen = b.zeilen.map((zeile, r) => {
    const kopf = zeile.some((z) => z?.art === 'kopf')
    let deckt: { stil: number; bis: number } | null = null
    const zellen = zeile.map((z, c) => {
      const ref = `${spaltenName(c)}${r + 1}`
      if (!z) {
        // überdeckte Zellen einer Verbindung bekommen denselben Stil (Hintergrund, Linie)
        return deckt && c <= deckt.bis ? `<c r="${ref}" s="${deckt.stil}"/>` : ''
      }
      const s = stilNr(stilVon(z))
      if (z.spalten && z.spalten > 1) {
        deckt = { stil: s, bis: c + z.spalten - 1 }
        verbunden.push(`${ref}:${spaltenName(deckt.bis)}${r + 1}`)
      }
      if (typeof z.wert === 'number') {
        const v = z.format === 'datum' || z.format === 'tag' ? excelDatum(z.wert) : z.wert
        return `<c r="${ref}" s="${s}"><v>${v}</v></c>`
      }
      if (z.wert === '') return `<c r="${ref}" s="${s}"/>`
      return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xml(z.wert)}</t></is></c>`
    }).join('')
    return `<row r="${r + 1}"${kopf ? ' ht="22" customHeight="1"' : ''}>${zellen}</row>`
  }).join('')

  const letzte = `${spaltenName(b.breiten.length - 1)}${Math.max(b.zeilen.length, 1)}`
  const einpassen = b.einpassen ?? true
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
${einpassen ? '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>\n' : ''}<dimension ref="A1:${letzte}"/>
<sheetViews>${ansicht}</sheetViews>
<sheetFormatPr defaultRowHeight="18" customHeight="1"/>
<cols>${spalten}</cols>
<sheetData>${zeilen}</sheetData>
${b.filter ? `<autoFilter ref="A1:${letzte}"/>` : ''}
${verbunden.length ? `<mergeCells count="${verbunden.length}">${verbunden.map((v) => `<mergeCell ref="${v}"/>`).join('')}</mergeCells>` : ''}
<pageMargins left="0.6" right="0.6" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="landscape"${einpassen ? ' fitToWidth="1" fitToHeight="0"' : ''}/>
${b.seitenUmbrueche?.length ? `<colBreaks count="${b.seitenUmbrueche.length}" manualBreakCount="${b.seitenUmbrueche.length}">${b.seitenUmbrueche.map((c) => `<brk id="${c}" max="1048575" man="1"/>`).join('')}</colBreaks>` : ''}
</worksheet>`
}

/** Blattnamen dürfen bei Excel höchstens 31 Zeichen lang sein und einige Zeichen nicht enthalten */
function blattName(name: string): string {
  return name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31)
}

export function xlsxDatei(blaetter: Blatt[], jetzt = new Date()): Uint8Array<ArrayBuffer> {
  const stile = xlsxStile(stileSammeln(blaetter))
  const namen = blaetter.map((b) => blattName(b.name))

  const filterNamen = blaetter
    .map((b, i) => b.filter
      ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xml(namen[i].replace(/'/g, "''"))}'!$A$1:$${spaltenName(b.breiten.length - 1)}$${Math.max(b.zeilen.length, 1)}</definedName>`
      : '')
    .join('')

  const eintraege = [
    {
      name: '[Content_Types].xml',
      inhalt: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${blaetter.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n')}
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>`,
    },
    {
      name: '_rels/.rels',
      inhalt: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`,
    },
    {
      name: 'docProps/core.xml',
      inhalt: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<dc:title>Finanzplaner</dc:title><dc:creator>Finanzplaner</dc:creator>
<dcterms:created xsi:type="dcterms:W3CDTF">${jetzt.toISOString().slice(0, 19)}Z</dcterms:created>
</cp:coreProperties>`,
    },
    {
      name: 'xl/workbook.xml',
      inhalt: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<bookViews><workbookView activeTab="0"/></bookViews>
<sheets>${namen.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>
${filterNamen ? `<definedNames>${filterNamen}</definedNames>` : ''}
</workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      inhalt: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${blaetter.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('\n')}
<Relationship Id="rId${blaetter.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    },
    { name: 'xl/styles.xml', inhalt: stile.xml },
    ...blaetter.map((b, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, inhalt: xlsxBlatt(b, i === 0, stile.index) })),
  ]
  return zip(eintraege, jetzt)
}

// MARK: - LibreOffice Calc (.ods)

const ODS_NS = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0" xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/"'

const ODS_ZAHLEN = `
<number:date-style style:name="N_datum" number:language="de" number:country="DE"><number:day number:style="long"/><number:text>.</number:text><number:month number:style="long"/><number:text>.</number:text><number:year number:style="long"/></number:date-style>
<number:date-style style:name="N_tag" number:language="de" number:country="DE"><number:day number:style="long"/><number:text>.</number:text><number:month number:style="long"/><number:text>.</number:text></number:date-style>
<number:currency-style style:name="N_euro_p" style:volatile="true" number:language="de" number:country="DE"><number:number number:decimal-places="2" number:min-decimal-places="2" number:min-integer-digits="1" number:grouping="true"/><number:text> </number:text><number:currency-symbol number:language="de" number:country="DE">€</number:currency-symbol></number:currency-style>
<number:currency-style style:name="N_euro" number:language="de" number:country="DE"><number:text>-</number:text><number:number number:decimal-places="2" number:min-decimal-places="2" number:min-integer-digits="1" number:grouping="true"/><number:text> </number:text><number:currency-symbol number:language="de" number:country="DE">€</number:currency-symbol><style:map style:condition="value()&gt;=0" style:apply-style-name="N_euro_p"/></number:currency-style>
<number:number-style style:name="N_zahl" number:language="de" number:country="DE"><number:number number:decimal-places="0" number:min-decimal-places="0" number:min-integer-digits="1" number:grouping="true"/></number:number-style>
<number:percentage-style style:name="N_proz" number:language="de" number:country="DE"><number:number number:decimal-places="1" number:min-decimal-places="1" number:min-integer-digits="1"/><number:text> %</number:text></number:percentage-style>`

const odsZahlStil: Record<Format, string | null> = { text: null, datum: 'N_datum', tag: 'N_tag', euro: 'N_euro', zahl: 'N_zahl', prozent: 'N_proz' }

function odsZellStil(name: string, s: Stil): string {
  const zahl = s.format !== 'text' || s.rechts
  const grund = s.art === 'kopf' ? KOPF_GRUND : s.art === 'abschnitt' ? ABSCHNITT_GRUND : s.art === 'summe' ? SUMME_GRUND : null
  const farbe = s.art === 'kopf' ? KOPF_TEXT : s.farbe ? FARBEN[s.farbe] : null
  const datenStil = odsZahlStil[s.format]
  return `<style:style style:name="${name}" style:family="table-cell" style:parent-style-name="Default"${datenStil ? ` style:data-style-name="${datenStil}"` : ''}>`
    + `<style:table-cell-properties style:vertical-align="middle" fo:padding-left="0.12cm" fo:padding-right="0.12cm"${grund ? ` fo:background-color="#${grund}"` : ''}${s.art === 'summe' ? ` fo:border-top="0.5pt solid #${LINIE}"` : ''}/>`
    + `<style:paragraph-properties fo:text-align="${zahl ? 'end' : 'start'}"/>`
    + `<style:text-properties${s.fett ? ' fo:font-weight="bold"' : ''}${farbe ? ` fo:color="#${farbe}"` : ''}/>`
    + '</style:style>'
}

/** Adresse wie „'Buchungen'.A1:'Buchungen'.G10“ */
function odsBereich(b: Blatt): string {
  const n = `'${b.name.replace(/'/g, "''")}'`
  return `${n}.A1:${n}.${spaltenName(b.breiten.length - 1)}${Math.max(b.zeilen.length, 1)}`
}

export function odsDatei(blaetter: Blatt[], jetzt = new Date()): Uint8Array<ArrayBuffer> {
  const stile = stileSammeln(blaetter)
  const zellStile = [...stile.values()].map(({ nr, stil }) => odsZellStil(`ce${nr + 1}`, stil)).join('\n')
  const stilName = (z: Zelle) => `ce${stile.get(stilSchluessel(stilVon(z)))!.nr + 1}`

  // Spaltenbreiten als eigene Stile
  const breiten = [...new Set(blaetter.flatMap((b) => b.breiten))]
  const spaltenStile = breiten.map((w) => ['auto', 'page'].map((umbruch) =>
    `<style:style style:name="co${w}${umbruch === 'page' ? 'u' : ''}" style:family="table-column"><style:table-column-properties fo:break-before="${umbruch}" style:column-width="${((w + 2) * 0.21).toFixed(2)}cm"/></style:style>`).join('')).join('')

  const tabellen = blaetter.map((b) => {
    const spalten = b.breiten.map((w, i) => `<table:table-column table:style-name="co${w}${b.seitenUmbrueche?.includes(i) ? 'u' : ''}" table:default-cell-style-name="Default"/>`).join('')
    const zeilen = b.zeilen.map((zeile) => {
      const kopf = zeile.some((z) => z?.art === 'kopf')
      let gedeckt = 0
      const zellen = zeile.map((z) => {
        if (!z) {
          if (gedeckt > 0) { gedeckt--; return '<table:covered-table-cell/>' }
          return '<table:table-cell/>'
        }
        gedeckt = 0
        let st = `table:style-name="${stilName(z)}"`
        if (z.spalten && z.spalten > 1) {
          st += ` table:number-columns-spanned="${z.spalten}" table:number-rows-spanned="1"`
          gedeckt = z.spalten - 1
        }
        if (typeof z.wert === 'string') {
          return z.wert === ''
            ? `<table:table-cell ${st}/>`
            : `<table:table-cell ${st} office:value-type="string"><text:p>${xml(z.wert)}</text:p></table:table-cell>`
        }
        switch (z.format) {
          case 'datum':
          case 'tag': {
            const [j, m, d] = tagTeile(z.wert)
            return `<table:table-cell ${st} office:value-type="date" office:date-value="${j}-${zwei(m)}-${zwei(d)}"/>`
          }
          case 'euro':
            return `<table:table-cell ${st} office:value-type="currency" office:currency="EUR" office:value="${z.wert}"/>`
          case 'prozent':
            return `<table:table-cell ${st} office:value-type="percentage" office:value="${z.wert}"/>`
          default:
            return `<table:table-cell ${st} office:value-type="float" office:value="${z.wert}"/>`
        }
      }).join('')
      return `<table:table-row table:style-name="${kopf ? 'roKopf' : 'ro'}">${zellen}</table:table-row>`
    }).join('\n')
    return `<table:table table:name="${xml(b.name)}" table:style-name="${(b.einpassen ?? true) ? 'ta' : 'taFrei'}">${spalten}\n${zeilen}</table:table>`
  }).join('\n')

  const filterBereiche = blaetter
    .map((b, i) => b.filter ? `<table:database-range table:name="__Anonymous_Sheet_DB__${i}" table:target-range-address="${xml(odsBereich(b))}" table:display-filter-buttons="true"/>` : '')
    .join('')

  const inhalt = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content ${ODS_NS} office:version="1.3">
<office:font-face-decls/>
<office:automatic-styles>
${ODS_ZAHLEN}
<style:style style:name="ta" style:family="table" style:master-page-name="Default"><style:table-properties table:display="true" style:writing-mode="lr-tb"/></style:style>
<style:style style:name="taFrei" style:family="table" style:master-page-name="Frei"><style:table-properties table:display="true" style:writing-mode="lr-tb"/></style:style>
<style:style style:name="ro" style:family="table-row"><style:table-row-properties style:row-height="0.6cm" fo:break-before="auto" style:use-optimal-row-height="false"/></style:style>
<style:style style:name="roKopf" style:family="table-row"><style:table-row-properties style:row-height="0.75cm" fo:break-before="auto" style:use-optimal-row-height="false"/></style:style>
${spaltenStile}
${zellStile}
</office:automatic-styles>
<office:body><office:spreadsheet>
${tabellen}
${filterBereiche ? `<table:database-ranges>${filterBereiche}</table:database-ranges>` : ''}
</office:spreadsheet></office:body>
</office:document-content>`

  const stileXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles ${ODS_NS} office:version="1.3">
<office:styles>
<style:default-style style:family="table-cell"><style:text-properties fo:language="de" fo:country="DE" fo:font-size="11pt"/></style:default-style>
<style:style style:name="Default" style:family="table-cell"/>
</office:styles>
<office:automatic-styles><style:page-layout style:name="pm1"><style:page-layout-properties style:print-orientation="landscape" fo:page-width="29.7cm" fo:page-height="21cm" style:scale-to-X="1" style:scale-to-Y="0"/></style:page-layout><style:page-layout style:name="pm2"><style:page-layout-properties style:print-orientation="landscape" fo:page-width="29.7cm" fo:page-height="21cm"/></style:page-layout></office:automatic-styles>
<office:master-styles><style:master-page style:name="Default" style:page-layout-name="pm1"/><style:master-page style:name="Frei" style:page-layout-name="pm2"/></office:master-styles>
</office:document-styles>`

  const fixierung = blaetter.map((b) => {
    const fix = b.fixiert ?? 0
    const eintrag = (name: string, typ: string, wert: number | string) => `<config:config-item config:name="${name}" config:type="${typ}">${wert}</config:config-item>`
    return `<config:config-item-map-entry config:name="${xml(b.name)}">`
      + eintrag('HorizontalSplitMode', 'short', 0)
      + eintrag('VerticalSplitMode', 'short', fix > 0 ? 2 : 0)
      + eintrag('HorizontalSplitPosition', 'int', 0)
      + eintrag('VerticalSplitPosition', 'int', fix)
      + eintrag('ActiveSplitRange', 'short', fix > 0 ? 2 : 0)
      + eintrag('PositionLeft', 'int', 0) + eintrag('PositionRight', 'int', 0)
      + eintrag('PositionTop', 'int', 0) + eintrag('PositionBottom', 'int', fix)
      + '</config:config-item-map-entry>'
  }).join('')
  const einstellungen = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-settings ${ODS_NS} office:version="1.3"><office:settings>
<config:config-item-set config:name="ooo:view-settings"><config:config-item-map-indexed config:name="Views"><config:config-item-map-entry>
<config:config-item config:name="ViewId" config:type="string">view1</config:config-item>
<config:config-item-map-named config:name="Tables">${fixierung}</config:config-item-map-named>
<config:config-item config:name="ActiveTable" config:type="string">${xml(blaetter[0]?.name ?? '')}</config:config-item>
</config:config-item-map-entry></config:config-item-map-indexed></config:config-item-set>
</office:settings></office:document-settings>`

  const meta = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta ${ODS_NS} office:version="1.3"><office:meta><dc:title>Finanzplaner</dc:title><meta:generator>Finanzplaner</meta:generator><meta:creation-date>${jetzt.toISOString().slice(0, 19)}</meta:creation-date></office:meta></office:document-meta>`

  const manifest = `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3">
<manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="${ODS_TYP}"/>
<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
<manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
<manifest:file-entry manifest:full-path="settings.xml" manifest:media-type="text/xml"/>
<manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>
</manifest:manifest>`

  return zip([
    { name: 'mimetype', inhalt: ODS_TYP },   // muss als erstes und unkomprimiert drinstehen
    { name: 'content.xml', inhalt },
    { name: 'styles.xml', inhalt: stileXml },
    { name: 'settings.xml', inhalt: einstellungen },
    { name: 'meta.xml', inhalt: meta },
    { name: 'META-INF/manifest.xml', inhalt: manifest },
  ], jetzt)
}
