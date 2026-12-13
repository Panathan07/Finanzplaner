# Finanzplaner – Web-App für iPhone und Mac

Die App läuft im Browser und wird wie eine normale App installiert – **ohne Xcode, ohne 7-Tage-Ablauf**.

**Adresse:** https://panathan07.github.io/Finanzplaner/

## Installieren

### iPhone
1. Adresse in **Safari** öffnen.
2. Teilen-Knopf → **Zum Home-Bildschirm** → Hinzufügen.
3. Ab jetzt über das Symbol starten: Vollbild, funktioniert auch offline.

### Mac
- **Safari:** Ablage › **Zum Dock hinzufügen …**
- **Chrome/Edge:** Symbol „Installieren“ rechts in der Adressleiste.

Updates kommen automatisch. Wenn unten „Neue Version verfügbar“ erscheint, auf **Neu laden** tippen.

## Synchronisierung einrichten (einmalig)

Die Daten liegen auf jedem Gerät lokal und werden **verschlüsselt** über ein privates GitHub-Repository abgeglichen. Es gibt keinen eigenen Server, und GitHub sieht nur unlesbare Daten.

1. Auf github.com ein **privates** Repository anlegen, z. B. `finanzplaner-daten`.
2. Einen **Fine-grained Token** erstellen (Settings › Developer settings › Personal access tokens):
   - Repository access: *Only select repositories* → das Daten-Repository
   - Permissions › **Contents: Read and write**
   - Ablaufdatum möglichst spät setzen. Wenn er abläuft, in der App unter Synchronisierung › „Neuen Token eintragen …“ einen neuen eingeben.
3. In der App: **Daten › Synchronisierung**. Repository (`name/finanzplaner-daten`) und Token eingeben, dann **Verbindung testen**, eine **Passphrase** festlegen und **Einschalten** wählen.
4. Auf dem zweiten Gerät dasselbe mit **demselben Token und derselben Passphrase**. Auf dem ersten Gerät kopiert „Token kopieren“ den Token (über die Zwischenablage kommt er per Handoff aufs iPhone). Vorhandene Daten werden zusammengeführt, nichts wird gelöscht.

Abgeglichen wird beim Öffnen (höchstens alle 15 Minuten), beim Verlassen der App, einige Minuten nach einer Änderung und jederzeit über „Jetzt synchronisieren“.

> **Passphrase gut aufbewahren.** Ohne sie sind die Daten im Repository nicht lesbar. Die Daten auf deinen Geräten bleiben aber erhalten.

## Daten aus der alten iPhone-/Mac-App übernehmen

1. In der alten App auf dem Mac einmal **Jetzt synchronisieren** wählen.
2. In der Web-App **Daten › Aus alter App übernehmen …** wählen und die Datei `Finanzen-Sync.json` aus dem Sync-Ordner (iCloud Drive) auswählen.

Das kann man beliebig oft wiederholen, es entstehen keine Duplikate. Einmal auf einem Gerät reicht, die Synchronisierung bringt die Daten auf die anderen.

## Funktionen

- **Monat:**
  - Saldo, Ausgaben-Ring und Ausgaben nach Kategorie
  - geplante Daueraufträge mit Prognose
  - Buchungen nach Tagen
  - „Gespart“: was diesen Monat aufs Tagesgeld oder ins Depot ging (abzüglich Entnahmen und Verkäufen), mit Sparquote und – bei mehreren Zielen – kurzer Aufteilung („Tagesgeld 200 € · Depot 150 €“)
  - im laufenden Monat der voraussichtliche Stand des Girokontos am Monatsende
- **Buchungen bearbeiten:**
  - **+** oder **⌘N** legt eine neue Buchung an, Antippen bearbeitet.
  - Lange drücken wählt die Buchung aus und startet den Auswahlmodus (weitere antippen, dann gemeinsam löschen). Auf dem Mac öffnet ein Rechtsklick ein Menü mit Bearbeiten, Auswählen und Löschen. Löschen geht auch über „Buchung löschen“ unten im Formular.
  - Seitlich wischen wechselt zwischen den Tabs.
  - **Mehrere löschen:** Auswählen bzw. **⌘⇧A**.
  - **Umbuchung** (sobald es mehr als ein Konto gibt): Geld zwischen eigenen Konten, z. B. Girokonto → Tagesgeld oder Abhebung Girokonto → Bargeld. Umbuchungen zählen weder als Einnahme noch als Ausgabe; aufs Tagesgeld zählen sie als „Gespart“. Bei Einnahmen und Ausgaben lässt sich das Konto wählen (z. B. Zinsen aufs Tagesgeld, Bäcker bar).
- **Vorlagen** für häufige Buchungen (Menü oben im Monat-Tab).
- **Jahr:** Einnahmen und Ausgaben pro Monat sowie Jahressummen, Gespart mit Sparquote und die Kontostände am Jahresende mit Zinsen. Mit Depot zusätzlich „Gespart und angelegt“ (je Tagesgeld bzw. Wertpapier) und „Zurück aus dem Depot“ (Verkäufe, Gewinn laut Abrechnung, Dividenden).
- **Vermögen:**
  - Gesamtstand aller Konten mit Verlauf der letzten 12 Monate
  - Konten: Girokonto, Tagesgeld und Bargeld (mit **+** anlegen). Einmal den Stand laut Bank (bzw. im Portemonnaie) eintragen – frühere und spätere Stände rechnet die App aus den Buchungen. Buchungen, die am selben Tag schon erfasst sind, gelten als enthalten; später eingetragene kommen dazu.
  - Pro Konto: Stand, Verlauf, „Kontostand prüfen“ (echten Stand eingeben → Abweichung als Buchung eintragen oder nur den Stand übernehmen), Zinsen, Sparziel mit Fortschritt und eine Prognose (12 Monate, 24 Monate, 5 Jahre) aus Sparrate und Zinssatz – nur eine Schätzung, keine Anlageempfehlung.
  - Gespart im Jahr mit Sparquote (Anteil an den Einnahmen; Zinsen zählen nicht als gespart)
  - „Bisherige Buchungen“: Ausgaben einer Kategorie wie „Sparen“ oder „Bargeld“ lassen sich in Umbuchungen aufs Tagesgeld bzw. Bargeld umwandeln (samt Daueraufträgen).
  - Depot: siehe unten.
- **Depot (z. B. S Broker):** zeigt, wohin das Geld für Aktien und ETFs geht und was zurückkommt – **kein Ersatz für den Broker**. Die App kennt keine Kurse und gibt keine Anlageempfehlung.
  - Anlegen unter Vermögen › **+** › „Depot“, darin die Wertpapiere (Name, Art, optional ISIN mit Prüfung, WKN, Handelswährung; optional der Bestand von vor der App).
  - Kauf = Umbuchung Girokonto → Depot, Verkauf = Umbuchung Depot → Girokonto; im Formular dazu das Wertpapier und optional Stück und Gewinn/Verlust laut Abrechnung. Dividenden sind Einnahmen in „Zinsen & Dividenden“ mit Wertpapier.
  - Wert: ab und zu unter „Wert aus dem Broker eintragen“ je Wertpapier den Wert in Euro abschreiben (optional mit Stück). Dazwischen rechnet die App letzter Wert + seitdem eingezahlt und zeigt „≈ … · Stand vom …“. Nach zwei Monaten ohne neuen Wert erinnert sie daran.
  - Depot-Seite: Wert, eingezahlt, Differenz, Verlauf, Wertpapiere, „Wohin ging das Geld“ (Jahr/insgesamt), „Zurück aus dem Depot“ je Jahr und die letzten Bewegungen. Wertpapier-Seite: Käufe, Verkäufe, Dividenden, Stück, eingetragene Werte (löschbar) und der Einstand nach FIFO – nur wenn bei allen Käufen und Verkäufen die Stückzahl bekannt ist; ein eingetragener Gewinn laut Abrechnung geht vor.
  - Sparplan: „Sparplan einrichten“ legt einen Dauerauftrag Girokonto → Depot mit Wertpapier an. Die Stückzahl jeder Rate schätzt die App aus dem letzten Wert mit Stückzahl (als „geschätzt“ markiert).
- **Planung:** Daueraufträge (Miete, Gehalt, Abos …) mit Rhythmus, Ende und Pause. Fällige Termine werden automatisch eingetragen. Beim Bearbeiten lässt sich eine Änderung (Bezeichnung, Betrag, Kategorie, Notiz) auf Wunsch auch auf die schon eingetragenen Buchungen übertragen – z. B. um einen Fehler zu korrigieren; einzeln geänderte Werte bleiben dabei erhalten.
- **Daten:**
  - CSV-Export (über das Teilen-Menü auch per AirDrop) und CSV-Import mit Vorschau. Die Spalten „Konto“ und „Gegenkonto“ enthalten nur die Kontonamen (leer = Girokonto); beim Import werden sie den vorhandenen Konten zugeordnet.
  - Kontoauszug der Sparkasse: im Online-Banking unter Umsätze › Export › „CSV-CAMT“ speichern und über „Importieren“ wählen. Eine Vorschau zeigt alle Umsätze mit vorgeschlagener Kategorie (änderbar, gilt dann für alle mit gleicher Bezeichnung). Schon vorhandene Buchungen und Daueraufträge werden erkannt und nicht doppelt eingetragen. IBAN, BIC, Referenzen, Kartendaten und Nummern werden weggelassen; in der Notiz steht nur der Kern des Verwendungszwecks. Fehlende Kategorien wie Bargeld, Nebenkosten oder Restaurant werden dabei angelegt.
    - Konten: Die App erkennt, von welchem Konto der Auszug stammt (Girokonto, Tagesgeld – auch mehrere Konten in einer Datei) und zeigt das oben in der Vorschau („erkannt ✓“); falsch erkannt lässt es sich dort umstellen, ein unbekanntes Konto wird als neues Tagesgeld-Konto angelegt. Gespeichert wird dafür nur ein verschlüsselter Fingerabdruck der Kontonummer (im Konto unter „Bearbeiten“ wieder löschbar), nie die Nummer selbst. Optional lässt sich der Stand laut Bank eintragen.
    - Umbuchungen: Überweisungen zwischen eigenen Konten (z. B. aufs Tagesgeld), Abhebungen (wenn es ein Bargeld-Konto gibt) und Umbuchungen wie bei früheren Importen werden als Umbuchung erkannt; in der Kategorie-Auswahl lässt sich das unter „Umbuchung zwischen deinen Konten“ ändern. Steht dieselbe Umbuchung in beiden Kontoauszügen, wird sie nur einmal eingetragen. Zinsen auf dem Tagesgeld landen als Einnahme auf dem Tagesgeld.
    - Bezeichnungen: Bei Kartenzahlungen nimmt die App den Namen des Geschäfts statt der Betreiberfirma (z. B. hinter „SumUp“ oder vor „Inh.“, bei Firmen wie „… Gastro GmbH“ aus dem Verwendungszweck – die Firma steht dann in der Notiz). Eine Bezeichnung lässt sich in der Vorschau antippen und ändern; das gilt für alle Umsätze derselben Gegenseite, und beim nächsten Import heißt sie gleich so. Auch späteres Umbenennen einer importierten Buchung wird gemerkt.
    - Beträge in Cent (z. B. „-4567“ statt „-45,67“) werden erkannt und umgerechnet.
    - Dividenden und Ausschüttungen heißen nach dem Wertpapier (z. B. „Dividende SAP“, „Ausschüttung iShares Core MSCI World“) und landen unter „Zinsen & Dividenden“; die auszahlende Bank steht in der Notiz.
    - Daueraufträge: Ein Umsatz wird einem Dauerauftrag zugeordnet, wenn er bis zu 5 Tage neben einem Termin liegt – oder bis zu einem halben Monat, wenn Name oder Kategorie passen (z. B. Miete, die erst ein paar Tage nach dem 1. abgebucht wird). Passt ein Umsatz zu einem Dauerauftrag, nur der Betrag ist anders (z. B. Mieterhöhung), ersetzt er den eingetragenen Termin und der Dauerauftrag bekommt den neuen Betrag (abwählbar). Umsätze mit der Kategorie eines Dauerauftrags lassen sich ihm von Hand zuordnen. Für Abos ohne Dauerauftrag kann direkt einer angelegt werden – mit vorgeschlagenem oder eigenem Rhythmus.
  - Tabelle zum Ansehen: formatierte Excel- (.xlsx) oder LibreOffice-Datei (.ods) mit einem Blatt pro Jahr (Jahresübersicht und die zwölf Monate als Tabellen nebeneinander) sowie Kategorien, Konten (Stände je Jahresende – Depots mit ungefährem Wert –, Gespart, Sparquote, Zinsen, Dividenden), Depot (je Wertpapier eingezahlt, Verkäufe, Dividenden, letzter Wert, Stück; je Jahr, was zurückkam) und Daueraufträgen; Umbuchungen stehen grau in den Monaten und zählen nicht als Ausgabe – nur zum Lesen, zum Zurückspielen den CSV-Export nehmen
  - Beispiel & Anleitung
  - **Lokale Sicherung:** Einmal am Tag (nur bei Änderungen) sowie vor Abgleich, Import und Wiederherstellen legt die App eine Kopie aller Daten auf dem Gerät ab. Ältere werden ausgedünnt (pro Tag, Woche, Monat – bis zu einem Jahr). Jede Sicherung lässt sich zurückholen („Fehlendes zurückholen“ oder „Stand von damals übernehmen“) oder als Datei speichern. Wird die App vom Home-Bildschirm gelöscht, sind die lokalen Sicherungen weg – deshalb ab und zu „Als Datei sichern“.
- **Einstellungen:**
  - Kategorien mit Symbol und Farbe
  - Darstellung (Hell/Dunkel/System)
  - abgelehnte Kategorie-Vorschläge zurücksetzen

## Entwicklung

Einmalig `npm install` ausführen, danach:

- `npm run dev` startet die lokale Vorschau.
- `npm test` führt die Tests aus.
- `npm run build` erstellt die fertige Version.

Jeder Push auf `main` baut und veröffentlicht automatisch über GitHub Actions.
