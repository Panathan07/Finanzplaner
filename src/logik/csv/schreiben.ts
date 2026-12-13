/** CSV-Export: Buchungen als Tabelle und Dateiname */
import { istWiederkehrend, type Buchung, type Konto, type Zeitpunkt } from '../../daten/modelle'
import { kontoName } from '../konten'
import type { Cent } from '../geld'
import { monatsAnfang } from '../datum'
import { spalten } from './typen'

export const zwei = (x: number) => String(x).padStart(2, '0')

/** 1250 → „12,50“ (wie String(format: "%.2f").replacing(".", ",")) */
function betragText(cent: Cent): string {
  const abs = Math.abs(cent)
  return `${cent < 0 ? '-' : ''}${Math.floor(abs / 100)},${zwei(abs % 100)}`
}

/** Setzt ein Feld in Anführungszeichen, wenn es Trenner, Anführungszeichen oder Zeilenumbrüche enthält. */
function maskieren(feld: string): string {
  if (/[;"\n\r]/.test(feld)) return '"' + feld.replace(/"/g, '""') + '"'
  return feld
}

/**
 * Tabelleninhalt: Semikolon als Trenner, Komma als Dezimalzeichen, BOM vorne, CRLF als Zeilenende
 * (so öffnet ein deutsches Excel die Datei direkt per Doppelklick korrekt).
 * Sortierung: zuerst nach Monat, innerhalb des Monats nach Datum.
 * „Konto“ leer = Girokonto; „Gegenkonto“ gesetzt = Umbuchung zwischen eigenen Konten (Namen, keine Kontonummern).
 */
export function csvText(buchungen: Buchung[], konten: Konto[] = []): string {
  const sortiert = [...buchungen].sort((a, b) => {
    const ma = monatsAnfang(a.datum), mb = monatsAnfang(b.datum)
    if (ma !== mb) return ma - mb
    return a.datum - b.datum
  })
  const zeilen = [spalten.join(';')]
  for (const b of sortiert) {
    const d = new Date(b.datum)
    const felder = [
      `${d.getFullYear()}-${zwei(d.getMonth() + 1)}`,
      String(d.getDate()),
      b.typ,
      b.kategorie,
      b.titel,
      betragText(b.betrag),
      istWiederkehrend(b) ? 'ja' : 'nein',
      b.notiz,
      b.dauerauftragID ?? '',
      b.konto ? kontoName(b.konto, konten) : '',
      b.gegenkonto ? kontoName(b.gegenkonto, konten) : '',
    ]
    zeilen.push(felder.map(maskieren).join(';'))
  }
  return '﻿' + zeilen.join('\r\n') + '\r\n'
}

/** „Finanzplaner_2026-12-11.csv“ */
export function dateiName(heute: Zeitpunkt = Date.now()): string {
  const d = new Date(heute)
  return `Finanzplaner_${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}.csv`
}
