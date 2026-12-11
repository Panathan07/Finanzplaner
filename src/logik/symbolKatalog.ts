/**
 * Symbol-Katalog mit deutschen Suchbegriffen – entspricht SymbolKatalog.swift.
 *
 * Statt SF Symbols (außerhalb von Apple-Apps nicht erlaubt) werden Lucide-Icons benutzt.
 * Jede Zeile des Swift-Katalogs wurde einem passenden Lucide-Icon zugeordnet; Einträge ohne
 * sinnvolles Gegenstück sind weggefallen. Zeigen mehrere SF-Symbole auf dasselbe Lucide-Icon,
 * werden ihre Suchbegriffe zu einem Eintrag zusammengefasst (keine doppelten Symbole).
 *
 * Wie in Swift kommen danach alle übrigen Lucide-Icons dazu – nur mit den englischen Wörtern
 * aus ihrem Namen („shopping-cart“ → „shopping“, „cart“).
 *
 * Eigene Symbole ergänzen: unten im Katalog eine Zeile „lucide-name | stichwort stichwort …“ einfügen.
 * Das erste Stichwort ist die Hauptbedeutung und wird bei der Suche leicht bevorzugt.
 */
import { dynamicIconImports, iconNames } from 'lucide-react/dynamic'

// MARK: - Öffentliche Schnittstelle

export interface SymbolEintrag {
  /** Lucide-Name, z. B. „shopping-cart“ */
  name: string
  /** Gruppe aus dem Katalog („Einkaufen“ …), bei den übrigen Lucide-Icons „Weitere“ */
  gruppe: string
  /** normalisiert: klein, ohne Umlaute */
  begriffe: string[]
  /** hat deutsche Suchbegriffe */
  deutsch: boolean
}

/** Kleinbuchstaben, ä/ae→a, ö/oe→o, ü/ue→u, ß→ss, Akzente weg – wie `normalisiert` in Swift */
export function normalisiert(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/ae/g, 'a')
    .replace(/oe/g, 'o')
    .replace(/ue/g, 'u')
    .trim()
}

// MARK: - Katalog

const katalogText = `
# Geld, Bank & Finanzen
banknote | geld bargeld scheine gehalt lohn einkommen
euro | euro geld währung eurozone europa
circle-euro | euro geld münze währung
badge-euro | euro geld
dollar-sign | dollar geld usd australische singapur
circle-dollar-sign | dollar münze geld
badge-dollar-sign | dollar geld
badge-cent | cent kleingeld
pound-sterling | pfund gbp england
circle-pound-sterling | pfund britisch währung
japanese-yen | yen japan währung yuan china renminbi
badge-japanese-yen | yen japan
swiss-franc | franken schweiz chf
badge-swiss-franc | franken schweiz
russian-ruble | rubel währung
indian-rupee | rupie indien währung
turkish-lira | lira türkei währung
philippine-peso | peso währung
georgian-lari | lari georgien
nigerian-naira | naira nigeria
kazakh-tenge | tenge kasachstan
currency | wechselkurs umtausch geld wechseln währung
bitcoin | bitcoin krypto kryptowährung
credit-card | kreditkarte karte zahlung girokarte ec kartennummer
credit-card-x | kartensperre betrug warnung
credit-card-reader | karte scannen zahlung kartenleser
wallet-cards | wallet pass gutschein karte
wallet | geldbörse portemonnaie brieftasche
piggy-bank | sparen sparschwein rücklagen notgroschen
coins | münzen kleingeld geld
hand-coins | spende spenden trinkgeld taschengeld
vault | tresor safe ersparnisse
receipt | quittung kassenbon beleg rechnung
calculator | rechner taschenrechner rechnen
ticket-percent | gutschein geschenkkarte guthaben rabatt
landmark | bank sparkasse finanzamt behörde amt institut
trending-up | aktien rendite investment börse depot etf anlage
trending-down | verlust kursverlust börse minus
chart-column | statistik auswertung balken
chart-no-axes-column | statistik diagramm
file-chart-column | bericht auswertung
chart-pie | budget anteil verteilung kuchendiagramm
chart-line | verlauf entwicklung kurve
chart-scatter | analyse daten punkte
file-chart-line | bericht analyse
percent | zinsen prozent rabatt kredit
diff | rechnen saldo plus minus differenz
sigma | summe gesamt total
hash | nummer zahl
square-function | mathe formel berechnung
radical | wurzel mathe
divide | teilen geteilt aufteilen
x | mal multiplizieren
equal | gleich ausgeglichen
arrow-left-right | überweisung transfer tausch
arrow-up-down | umschichten sortieren
arrow-right-left | tausch wechsel
refresh-cw | abo erneuerung wiederholung verlängerung
rotate-cw | wiederholen erneut aktualisieren
rotate-ccw | rückgängig zurück
undo | zurück rückerstattung
undo-2 | erstattung rückerstattung retoure rückgabe
circle-arrow-down | einnahme eingang zufluss
circle-arrow-up | ausgabe abgang abfluss
arrow-down-to-line | einzahlung download
arrow-up-to-line | auszahlung upload
repeat-2 | tausch umwandeln wechseln
arrow-up-right | steigerung wachstum
arrow-down-right | rückgang sinken
external-link | öffnen extern
tag | preis etikett angebot schnäppchen
tag-x | gratis kostenlos ohne preis
barcode | strichcode kasse einkauf
scan-barcode | scannen kasse
qr-code | qr code zahlung
scan-qr-code | qr scannen
signature | unterschrift vertrag abschluss
badge | siegel garantie
badge-check | garantie zertifikat geprüft
target | ziel sparziel
crosshair | ziel fokus
flag | flagge ziel meilenstein
goal | ziel erreicht rennen
flag-triangle-right | wettbewerb rennen
trophy | pokal gewinn prämie wettbewerb
medal | medaille auszeichnung
award | auszeichnung schleife prämie lorbeer gewinn
crown | krone luxus premium
star | stern favorit bonus
circle-star | stern bewertung
star-half | bewertung halb
sparkle | glanz neu besonders
handshake | handschlag vertrag partnerschaft deal geschäft
thumbs-up | gut zustimmung like
thumbs-down | schlecht ablehnung
hand | stopp hilfe ehrenamt hallo gruß hand
pointer | zeigen tipp hinweis tippen antippen
pen-tool | zeichnen malen entwerfen
soap-dispenser-droplet | pflege hygiene sauber
heart-pulse | gesundheitsakte vorsorge herzfrequenz fitness
# Einkaufen
shopping-cart | einkaufen supermarkt lebensmittel einkauf warenkorb shopping
shopping-cart-plus | einkaufsliste hinzufügen
shopping-cart-minus | entfernen einkauf
shopping-basket | korb einkaufen markt wochenmarkt lebensmittel
shopping-bag | tasche shopping einkaufen tüte
groceries | lebensmittel einkaufstüte supermarkt
handbag | handtasche mode accessoires
store | laden geschäft shop einzelhandel
package | paket versand bestellung amazon lieferung
package-arrow-bend-up-left | rücksendung retoure paket
archive | archiv karton lager
box | paket karton
gift | geschenk geburtstag weihnachten präsent
hamburger | fastfood takeaway lieferdienst imbiss burger
# Essen & Trinken
utensils | restaurant essen mittagessen abendessen gastronomie kantine
utensils-crossed | restaurant essen
coffee | café kaffee frühstück bäckerei tee tasse heißgetränk
wine | wein bar alkohol ausgehen getränke
beer | bier kneipe getränke
glass-water | wasser flasche getränke
cake | geburtstag kuchen torte feier
croissant | bäckerei brötchen frühstück
pizza | pizza lieferdienst essen bestellen
ice-cream-cone | eis eisdiele
salad | salat gesund
apple | obst apfel
carrot | gemüse lebensmittel bio gesund
popcorn | snacks süßigkeiten kino knabbern
fish | fisch meeresfrüchte angeln aquarium
chef-hat | kochen koch kochkurs
cooking-pot | kochen pfanne küche topf herd
microwave | mikrowelle küche
refrigerator | kühlschrank küche haushaltsgerät
leaf | bio vegan pflanzen natur garten grün
# Wohnen & Haushalt
house | miete wohnung haus zuhause wohnen
house-heart | heimat zuhause
building | gebäude haus
building-complex | wohnung immobilie büro firma
factory | firma unternehmen fabrik co2 emissionen
key | schlüssel kaution miete
key-round | schlüssel zugang passwort schlüsselbund
key-square | autoschlüssel funkschlüssel
lock | schloss sicherheit
lock-open | offen entsperrt
shield-lock | sicherheit schutz
sofa | möbel couch wohnzimmer einrichtung
armchair | stuhl möbel sessel
rocking-chair | liegestuhl entspannung
shelving-unit | schrank möbel regal
bed-double | bett hotel übernachtung schlafen
bath | badewanne bad
shower-head | dusche bad handbrause
toilet | toilette wc bad
washing-machine | waschmaschine wäsche waschen trockner
fan | ventilator lüfter deckenventilator
air-vent | klimaanlage kühlung luftreiniger klimagerät
heater | heizung heizkörper
flame-kindling | kamin feuer wärme
lamp-desk | schreibtischlampe licht
lamp | tischlampe licht deko
lamp-floor | stehlampe licht
lamp-ceiling | deckenlampe licht kronleuchter deckenleuchte
lightbulb | glühbirne licht strom idee led ideen
toggle-right | lichtschalter schalter
plug | stecker strom gerät steckdose mehrfachsteckdose
faucet | wasserhahn wasser spüle küche abwasch
droplet | wasser nebenkosten tropfen leck wasserstand verbrauch
droplets | feuchtigkeit luftbefeuchter luftentfeuchter
flame | gas heizung feuer
thermometer | temperatur heizung fieber krank
thermometer-sun | hitze sommer warm
thermometer-snowflake | kälte winter frost kalt
zap | strom energie elektrizität
battery-charging | stromspeicher batterie aufladen akku laden
battery-full | batterie akku voll
battery-low | batterie akku leer
battery-plus | powerbank akku
car-battery | batterie autobatterie
door-open | tür eingang
door-closed | tür geschlossen
balcony | balkontür terrasse balkon
blinds | rollladen jalousie vorhang raffrollo
door-closed-locked | türschloss code
bell-electric | türklingel klingel
webcam | webcam kamera
radar | sensor bewegungsmelder
alarm-smoke | rauchmelder rauch
spray-can | reinigung putzen putzmittel
broom-sparkles | reinigung sauber putzen
trash | müll abfall entsorgung papierkorb löschen
trash-off | kein müll
hammer | handwerker reparatur werkzeug baumarkt
wrench | schraubenschlüssel reparatur werkzeug
toolbox | reparatur werkstatt wartung service
screwdriver | schraubenzieher werkzeug
brush | farbe streichen renovierung pinsel malen
paint-roller | malerrolle streichen renovieren
ruler | lineal messen
tent | zelt camping
tent-tree | camping zelten
# Garten & Natur
tree-deciduous | baum garten natur
flower | blume pflanze blumen
sprout | garten pflanzen säen
plant-pot | zimmerpflanze pflanze blumentopf
shovel | garten schaufel
recycle | recycling nachhaltig wiederverwerten
globe | welt internet international globus erdkunde
earth | europa welt reise ausland amerika asien australien
mountain | berge wandern alpen ausflug
waves-horizontal | wasser see meer schwimmen
tree-palm | palme urlaub strand
sun | sonne sommer
sun-dim | sonne
sunrise | sonnenaufgang morgen
sunset | sonnenuntergang abend horizont
moon | mond nacht schlafen vollmond neumond
moon-star | nacht sterne
cloud | wolke cloud speicher icloud
cloud-rain | regen wetter
cloud-sun | wetter bewölkt
cloud-lightning | gewitter unwetter wärmegewitter nachtgewitter
cloud-snow | schnee winter schneeregen
cloud-fog | nebel
snowflake | schnee winter kälte schneesturm
wind | wind sturm
tornado | tornado sturm hurrikan tropensturm
rainbow | regenbogen
umbrella | regenschirm versicherung schutz
sparkles | glitzer neu besonders kosmetik
# Mobilität & Verkehr
car | auto kfz fahrzeug pkw
car-front | carsharing mitfahren
car-taxi-front | taxi
siren | auto alarm blaulicht
bus | bus öpnv nahverkehr
bus-front | doppeldecker bus stadtrundfahrt
tram-front | straßenbahn bahn öpnv
cable-car | seilbahn gondel ski
train-front | zug bahn db fernverkehr deutschlandticket waggon
train-front-tunnel | sbahn ubahn stadtbahn tunnel
ship | fähre schiff autofähre
sailboat | segelboot segeln boot
plane | flugzeug flug reise urlaub
plane-takeoff | abflug flughafen
plane-landing | ankunft landung
scooter | roller e-scooter
motorbike | motorrad
steering-wheel | lenkrad fahren führerschein fahrzeug übergabe
fuel | tanken benzin diesel sprit tankstelle
ev-charger | ladestation elektroauto laden e-auto ladekabel
square-letter-p | parken parkplatz
parking-meter | parken parkgebühr parkhaus
road | autobahn straße maut
truck | lkw umzug transporter lieferung spedition
van | transporter kleinbus umzug
engine | motor werkstatt inspektion
luggage | koffer urlaub reise gepäck rollkoffer
baggage-claim | gepäck flughafen
backpack | rucksack schule wandern
parasol | urlaub strand ferien
map | karte reise stadtplan
map-pin | ort standort
map-pinned | ort standort ausflug
navigation | standort navigation richtung
signpost | wegweiser richtung kreuzung
binoculars | fernglas ausflug beobachten
compass | kompass navigation
ticket | ticket eintritt fahrkarte veranstaltung
person-walking | zu fuß gehen spazieren walking
person-wheelchair | rollstuhl barrierefrei
baby | kinderwagen baby kind kinder
# Technik & Elektronik
smartphone | handy smartphone mobilfunk
tablet | tablet ipad
laptop | laptop computer notebook technik
computer | computer pc rechner
pc-case | pc computer
monitor | monitor bildschirm
tv | fernseher fernsehen streaming rundfunk
tv-minimal-play | apple tv streaming receiver fernsehen premium
watch | smartwatch uhr armbanduhr schmuck
earbuds | kopfhörer earbuds
speaker | lautsprecher smart speaker hifi musik stereo
headphones | kopfhörer musik podcast musik hören
keyboard | tastatur zubehör
mouse | maus zubehör
printer | drucker druckerpatronen nadeldrucker
scan-line | scanner dokumente
hard-drive | festplatte speicher backup ssd
microchip | speicher chip ram
cpu | prozessor chip technik
disc | dvd laufwerk
cable | kabel anschluss antennenkabel stromkabel
usb | kabel adapter
hdmi-port | streaming stick
network | netzwerk internet
wifi | internet wlan dsl router glasfaser hotspot tethering
router | router internet
radio-tower | funk mobilfunk radio
radio | funk signal sender
signal | mobilfunk empfang netz
card-sim | sim karte mobilfunk handyvertrag
nfc | nfc tag
server | server hosting webseite
server-nas | netzlaufwerk nas
camera | kamera fotografie foto aufnehmen
video | video kamera filmen videoanruf
image | foto bild
images | fotos bilder fotoalbum
film | film kino filme sammlung
monitor-play | video streaming youtube
radio-receiver | radio sender verstärker receiver
mic | mikrofon aufnahme podcast
volume-2 | lautsprecher ton laut
flashlight | taschenlampe licht
flashlight-off | taschenlampe aus
app-window | app anwendung
layout-grid | apps smartphone allgemein diverses kacheln
app-window-mac | fenster programm
terminal | terminal programmieren
code | code programmieren entwickler
braces | code programmieren
bug | fehler bug marienkäfer
link | link verknüpfung
paperclip | büroklammer anhang
at-sign | email adresse
gamepad-2 | spiele gaming konsole videospiele playstation xbox
joystick | arcade spielekonsole joystick spiele
locate | airtag tracker suchen
rectangle-goggles | vision pro brille vr
# Kommunikation & Büro
phone | telefon festnetz anruf
phone-outgoing | ausgehender anruf
phone-incoming | eingehender anruf
phone-off | auflegen
phone-call | verbindung telefon anruf
message-circle | nachricht sms
message-square | nachricht chat
message-square-reply | antwort chat
messages-square | unterhaltung chat
messages-circle | gruppenchat chat
message-square-quote | zitat kommentar
message-square-text | textnachricht
message-square-dot | neue nachricht
message-circle-more | schreibt nachricht
message-circle-exclamation-point | wichtige nachricht
message-circle-question-mark | frage support
message-circle-plus | neue nachricht
message-circle-check | bestätigung
message-square-share | nachricht senden
voicemail | sprachnachricht
captions | untertitel
mail | post brief email porto
mail-open | brief geöffnet
mail-dot | neue post
mail-plus | email hinzufügen
mails | post briefe
send | versand senden
inbox | ablage eingang posteingang
file | dokument datei
file-text | dokument rechnung vertrag beleg text
copy | kopie duplikat vorlage
file-type | dokument text
file-input | dokument anhängen
file-plus | neues dokument
file-search | dokument suchen prüfen
notepad-text | notiz text
sticky-note | notiz zettel
clipboard-list | checkliste aufgaben
clipboard | klemmbrett liste
list | liste aufzählung
list-checks | checkliste aufgaben todo
calendar | kalender termin monatlich
calendar-clock | termin uhrzeit fälligkeit frist
calendar-plus | neuer termin
calendar-range | tagesplan
book | buch lesen roman
library | bücher bibliothek
book-open | buchseiten
newspaper | zeitung abo nachrichten zeitschrift magazin
scroll-text | speisekarte menü
notebook | lehrbuch schulbuch heft
book-a | wörterbuch sprache
bookmark | lesezeichen merken
graduation-cap | studium uni schule bildung kurs
school | schule schulbank klasse
pencil | stift schreiben schule spitze
pencil-line | schreiben
highlighter | textmarker
pencil-ruler | zeichnen technik planen
line-squiggle | kritzeln zeichnen
lasso | auswahl
eraser | radiergummi
scissors | schere friseur basteln
palette | kunst malen hobby
pipette | farbe pipette
wand-sparkles | magie zaubern
folder | ordner dateien ablage
folder-plus | neuer ordner
briefcase | arbeit job beruf büro geschäftlich
briefcase-business | koffer geschäftlich aktenkoffer geschäftsreise
id-card | ausweis dokumente pass profil
user-key | zugang login
square-user | profil
circle-user | person profil konto
user | person mensch figur
users | zwei personen paar freunde partner gemeinschaft gespräch
users-round | gruppe team verein mitgliedsbeitrag reihe
user-plus | mitglied hinzufügen kontakt
megaphone | werbung marketing ankündigung
bell | glocke benachrichtigung erinnerung
bell-off | stumm keine benachrichtigung
alarm-clock | wecker alarm klingeln
clock | uhr zeit stunden tischuhr
timer | timer zeit stoppuhr
hourglass | sanduhr warten frist abgelaufen
settings | einstellungen zahnrad
cog | technik mechanik
sliders-horizontal | einstellungen regler
search | suche lupe
eye | sehen auge augen schauen
eye-off | versteckt privat
info | info hinweis
circle-question-mark | unbekannt frage sonstiges unklar
triangle-exclamation-point | warnung mahnung notfall strafe bußgeld
circle-exclamation-point | wichtig achtung
circle-check | erledigt bezahlt
circle-x | abgelehnt storniert
circle-plus | hinzufügen neu
circle-minus | abziehen weniger
ban | verboten nein
power | an aus strom
infinity | unendlich dauerhaft
pin | pin anheften merken
# Gesundheit & Körper
heart | gesundheit liebe herz spende
activity | ekg herz arzt
briefcase-medical | arzt gesundheit apotheke erste hilfe krankenkasse
cross | kreuz kirche religion
church | kirche religion kirchensteuer
test-tube-diagonal | labor blut test
tablets | medikamente apotheke tabletten
pill | tablette medikament
syringe | impfung spritze arzt
bandage | pflaster verletzung
stethoscope | arzt untersuchung hausarzt
hospital | krankenhaus klinik
brain | gehirn denken
brain-cog | psychologie therapie mental
ear | ohr hören hörgerät hörtest
glasses | brille optiker sonnenbrille sommer
mouth | mund zahnarzt
virus | bakterien virus
iv-bag | krankenhaus infusion
ambulance | notarzt rettungsdienst notfall
test-tubes | labor test
flask-conical | labor chemie
atom | wissenschaft physik
bed | schlaf müde entspannung schlafen
person-arms-spread | barrierefreiheit umarmung freunde freude winken
toothbrush | zahn zahnarzt zahnbürste
square-activity | ekg befund
heart-crack | trennung liebeskummer
shield-plus | rettung schutz
face-slightly-smiling | lächeln glücklich zufrieden
scale | waage gericht recht
# Pflege & Mode
shirt | kleidung mode klamotten shirt
sport-shoe | schuh schuhe sneaker paar
jacket | jacke kleidung winter mantel
cap | kappe mütze
gem | schmuck kette diamant
perfume-bottle | parfüm kosmetik duft
tube-lotion | creme kosmetik pflege
# Familie, Kinder & Tiere
persons-holding-hands | kinder familie kita eltern kindergeld
person | person stehen
toy-brick | teddy spielzeug kinder
balloon | luftballon party kindergeburtstag luftballons feier
party-popper | party feier fest event feuerwerk silvester neujahr
puzzle | puzzle spiel hobby erweiterung
paw-print | haustier hund katze tierarzt tierfutter
dog | hund haustier hundesteuer
cat | katze haustier
bird | vogel haustier
rabbit | hase kaninchen
turtle | schildkröte
# Freizeit & Kultur
dices | würfel spiele brettspiel glücksspiel lotto
playing-cards | karten herz kartenspiel
club | kartenspiel kreuz
spade | kartenspiel pik
diamond | diamant raute kartenspiel karo
drama | theater oper kultur schauspiel kunst kreativ
eighth-note | musik spotify konzert zuhause
list-music | playlist musik
mic-vocal | karaoke singen
eighth-notes | noten musik
guitar | gitarre instrument
piano | klavier musikunterricht
metronome | metronom musik üben
fishing-rod | angeln fischen
cinema | kino film
ferris-wheel | freizeitpark kirmes riesenrad
roller-coaster | achterbahn freizeitpark
castle | burg schloss ausflug
# Sport
football | fußball verein spielen
basketball | basketball spielen
football-helmet | american football spielen
baseball | baseball spielen
volleyball | volleyball beachvolleyball spielen
tennis-ball | tennis ball schläger spielen
hockey-stick | eishockey hockey
rugby-ball | rugby spielen
mountain-snow | ski skifahren skiurlaub snowboard abfahrt skipass langlauf
dumbbell | fitness fitnessstudio gym hantel
kayak | rudern kanu paddeln
person-running | laufen joggen sport fitness
person-swimming | schwimmen schwimmbad freiwasser see
hiking-stick | wandern
ice-skate | schlittschuh eislaufen
golf-ball | golf
shuttlecock | badminton federball
table-tennis | tischtennis
boxing-glove | boxen kampfsport kickboxen
hand-fist | kampfsport karate judo
swords | fechten
bow-arrow | bogenschießen
bowling | bowling kegeln
biceps-flexed | krafttraining gewichte training
person-cycling | fahrrad rad radfahren radtour spinning indoor cycling
whistle | schiedsrichter trainer pfeife
podium | siegertreppchen wettkampf
# Formen & Sonstiges
grip | raster punkte
cuboid | würfel 3d
cylinder | zylinder
pyramid | pyramide
cone | kegel
hexagon | sechseck
octagon | achteck stopp
triangle | dreieck
square | quadrat
circle | kreis
ellipse | oval
rectangle-horizontal | rechteck
shield | versicherung schutz haftpflicht absicherung sicherheit
shield-half | schutz sicherheit
shield-check | geschützt abgesichert
life-buoy | rettungsring hilfe support
circle-ellipsis | sonstiges sonstige andere diverses rest
ellipsis | mehr weitere
letters | buchstaben alphabet
type | text schrift
case-sensitive | zeichen buchstabe
# Wetter & Himmel
cloud-drizzle | nieselregen wetter
cloud-rain-wind | starkregen unwetter
cloud-hail | hagel unwetter
cloud-moon | nacht bewölkt
cloud-sun-rain | schauer wetter sonne regen
cloud-moon-rain | regen nacht
haze | dunst staub hitze
sun-snow | sonne schnee
waves-arrow-up | hochwasser flut
# Teilen, Speichern & Aktionen
share | teilen senden export
download | speichern download import app laden
square-pen | bearbeiten notiz schreiben
form | formular ausfüllen
file-down | dokument herunterladen
file-up | dokument hochladen
archive-arrow-down | eingang ablage
archive-arrow-up | ausgang versenden
folder-minus | ordner entfernen
folder-user | geteilter ordner
folder-cog | ordner einstellungen
clipboard-paste | einfügen kopieren
file-scan | dokument scannen
file-archive | archiv zip
file-lock | vertraulich dokument
file-image | dokument bild bericht
layout-list | liste übersicht
clipboard-check | checkliste befund aufgaben
list-ordered | nummerierte liste
cloud-upload | cloud hochladen backup
cloud-download | cloud herunterladen
cloud-check | gesichert backup
split | verzweigung aufteilen
merge | zusammenführen
repeat | abo abonnement wiederkehrend monatlich
repeat-1 | einmal wiederholen
shuffle | zufall mischen
play | abspielen start
pause | pause
circle-stop | stopp
fast-forward | vorspulen
rewind | zurückspulen
circle-dot | aufnahme ziel punkt
skip-back | zurück
skip-forward | vorwärts
rotate-ccw-clock | verlauf historie
# Medien
volume-x | stumm leise
mic-off | stumm mikrofon aus
audio-waveform | audio ton
audio-lines | audio
aperture | blende fotografie
switch-camera | kamera drehen
frame | bilderrahmen kunst
layers | stapel sammlung karten
list-video | mediathek videos
clapperboard | film dreh kino
cassette-tape | kassette aufnahme
disc-3 | cd dvd
# Text & Schrift
italic | kursiv schrift
underline | unterstrichen
strikethrough | durchgestrichen
a-large-small | schriftgröße
text-align-start | text links
text-align-center | text zentriert
quote | zitat
section | paragraph recht gesetz
gavel | gericht anwalt recht urteil
text-cursor-input | text eingabe
# Sicherheit
lock-keyhole | sicher geschützt
scan-face | face id gesichtserkennung
fingerprint-pattern | touch id fingerabdruck
shield-exclamation-point | sicherheitswarnung
shield-x | ungeschützt
shield-user | verifiziert identität
earth-lock | vpn sicher
# Personen
log-out | abreise
log-in | ankunft
speech | sprechen anruf
user-round-clock | arbeitszeit schicht warten termin
user-round | büste person
contact | kontakte adressbuch kontakt email
user-check | bestätigt konto
user-exclamation-point | konto problem
user-x | kontakt entfernen
hand-grab | greifen zoom
# Uhren & Messung
gauge | tacho messen leistung luftdruck wetter
circle-gauge | tacho geschwindigkeit
weight | waage gewicht abnehmen
clock-check | pünktlich erledigt
clock-exclamation-point | verspätet überfällig
# Markierungen
bell-dot | neue benachrichtigung
bell-ring | klingeln läuten
pin-off | lösen
bookmark-x | lesezeichen entfernen
flag-off | kein ziel
map-pin-off | kein ort
pencil-off | nicht bearbeiten
forward | weiterleiten
reply | antworten
# Orte
shell | muschel strand fossil
# Spiel
dice-1 | würfel eins
dice-2 | würfel zwei
dice-3 | würfel drei
dice-4 | würfel vier
dice-5 | würfel fünf spiel
dice-6 | würfel sechs
wand | magie effekt
# Tabellen & Übersichten
chart-column-increasing | steigend aufsteigend
chart-column-decreasing | fallend absteigend
table | tabelle excel
grid-3x3 | raster übersicht
grid-2x2 | kacheln aufteilen vier
columns-3 | spalten
group | gruppe
numbers | zahlen eingabe
square-plus | hinzufügen
square-minus | abziehen
copy-plus | duplizieren
square-check | abgehakt erledigt
square-x | abgebrochen
square-exclamation-point | achtung
square-star | favorit
# Pfeile
arrow-up | hoch oben steigen
arrow-down | runter unten sinken
arrow-left | links zurück
arrow-right | rechts weiter
circle-arrow-right | weiter
circle-arrow-left | zurück
move-vertical | hoch runter schwankend
move-horizontal | hin und her
maximize-2 | vergrößern
minimize-2 | verkleinern
corner-up-right | abbiegen rechts
corner-down-left | eingabe zurück
redo | wiederholen
route | navigation route strecke
iteration-cw | rundweg
arrow-right-to-line | ende
arrow-left-to-line | anfang
arrow-big-up | nach oben
arrow-big-down | nach unten
arrow-big-left | nach links
arrow-big-right | nach rechts
chevron-up | auf
chevron-down | ab
chevron-right | weiter
chevron-left | zurück
chevrons-up-down | auswahl
# Formen extra
square-dashed | auswahl rahmen
circle-dashed | kreis gestrichelt
box-dashed | platzhalter
bomb | explosion knall
asterisk | stern fußnote
contrast | kontrast halb
# Kommunikation extra
languages | sprache übersetzen
signal-zero | kein empfang
wifi-off | kein internet internet störung
cast | airplay video
airplay | airplay musik
waypoints | netzwerk verbindung
`

/** Wird beim ersten Zugriff einmal aufgebaut */
let eintraegeCache: SymbolEintrag[] | null = null

/** Lucide-Namen, die es wirklich gibt (inkl. alter Namen/Aliase) */
const vorhanden = new Set<string>(iconNames)

/**
 * Alle übrigen Lucide-Icons ohne Aliase (z. B. „home“ = „house“): Aliase laden dieselbe Datei,
 * daher werden sie am Lade-Befehl erkannt. Klappt das nicht, werden alle Namen genommen.
 */
function lucideOhneAliase(): string[] {
  const importe = dynamicIconImports as Record<string, () => unknown>
  const gruppen = new Map<string, string[]>()
  for (const name of iconNames) {
    const quelle = String(importe[name])
    const g = gruppen.get(quelle)
    if (g) g.push(name)
    else gruppen.set(quelle, [name])
  }
  if (gruppen.size < iconNames.length / 2) return [...iconNames]
  // Bevorzugt den Namen, der im Dateinamen steht („house.mjs“ bzw. „house-AbC123.js“), nicht den Alias „home“
  return [...gruppen].map(([quelle, namen]) => {
    const passend = namen.filter((n) => quelle.includes(`/${n}.`) || quelle.includes(`/${n}-`))
    return passend.sort((a, b) => b.length - a.length)[0] ?? namen[0]
  })
}

/** Teilt den Katalog in Einträge auf. Gleiche Lucide-Namen werden zusammengefasst. */
export function katalogZeilen(): { name: string; gruppe: string; woerter: string[] }[] {
  const ergebnis: { name: string; gruppe: string; woerter: string[] }[] = []
  const nachName = new Map<string, { name: string; gruppe: string; woerter: string[] }>()
  let gruppe = ''
  for (const zeile of katalogText.split('\n')) {
    const t = zeile.trim()
    if (t === '') continue
    if (t.startsWith('#')) {
      gruppe = t.slice(1).trim()
      continue
    }
    const i = t.indexOf('|')
    if (i < 0) continue
    const name = t.slice(0, i).trim()
    const woerter = t.slice(i + 1).trim().split(/\s+/).filter((w) => w !== '')
    const alt = nachName.get(name)
    if (alt) {
      alt.woerter.push(...woerter.filter((w) => !alt.woerter.includes(w)))
      continue
    }
    const e = { name, gruppe, woerter }
    nachName.set(name, e)
    ergebnis.push(e)
  }
  return ergebnis
}

function eintraege(): SymbolEintrag[] {
  if (eintraegeCache) return eintraegeCache
  const gesehen = new Set<string>()
  const ergebnis: SymbolEintrag[] = []

  // 1. Eigener Katalog mit deutschen Begriffen
  for (const z of katalogZeilen()) {
    if (gesehen.has(z.name) || !vorhanden.has(z.name)) continue
    gesehen.add(z.name)
    const begriffe = [...z.woerter.map(normalisiert), ...z.name.split('-').map(normalisiert)]
    ergebnis.push({ name: z.name, gruppe: z.gruppe, begriffe, deutsch: true })
  }

  // 2. Alle übrigen Lucide-Icons (englische Wörter aus dem Namen)
  for (const name of lucideOhneAliase().sort()) {
    if (gesehen.has(name)) continue
    gesehen.add(name)
    ergebnis.push({ name, gruppe: 'Weitere', begriffe: name.split('-').map(normalisiert), deutsch: false })
  }
  eintraegeCache = ergebnis
  return ergebnis
}

/** Alle verfügbaren Symbole: zuerst die mit deutschen Begriffen, dann die übrigen */
export function alleSymbole(): string[] {
  return eintraege().map((e) => e.name)
}

/** Alle Einträge (mit Gruppe und Begriffen) */
export function symbolEintraege(): readonly SymbolEintrag[] {
  return eintraege()
}

/** Anzahl Symbole mit deutschen Suchbegriffen */
export function anzahlDeutsch(): number {
  return eintraege().filter((e) => e.deutsch).length
}

/** Anzahl aller verfügbaren Symbole */
export function anzahlGesamt(): number {
  return eintraege().length
}

/** Gibt es ein Lucide-Icon mit diesem Namen (auch alte Namen)? */
export function symbolExistiert(name: string): boolean {
  return name !== '' && vorhanden.has(name)
}

// MARK: - Suche

/**
 * Sucht passende Symbole, am besten passende zuerst.
 * Mehrere Wörter: zuerst Symbole, die zu allen Wörtern passen; gibt es keine, reicht eins.
 * Leerer Text → alle Symbole.
 */
export function symbolSuchen(text: string): string[] {
  const woerter = normalisiert(text)
    .split(/[ ,-]/)
    .filter((w) => w !== '')
  if (woerter.length === 0) return alleSymbole()
  const mitAllen = bewerten(woerter, true)
  return mitAllen.length === 0 ? bewerten(woerter, false) : mitAllen
}

function bewerten(woerter: string[], alleNoetig: boolean): string[] {
  const treffer: { name: string; punkte: number; index: number }[] = []
  eintraege().forEach((eintrag, index) => {
    let summe = 0
    let fehlt = false
    for (const wort of woerter) {
      const p = punkte(wort, eintrag.begriffe)
      if (p === 0) fehlt = true
      summe += p
    }
    if (summe > 0 && !(alleNoetig && fehlt)) {
      // Symbole mit deutschen Begriffen bei Gleichstand bevorzugen
      treffer.push({ name: eintrag.name, punkte: summe * 2 + (eintrag.deutsch ? 1 : 0), index })
    }
  })
  return treffer
    .sort((a, b) => (a.punkte !== b.punkte ? b.punkte - a.punkte : a.index - b.index))
    .map((t) => t.name)
}

/**
 * Wie gut passt ein Suchwort zu den Begriffen eines Symbols?
 * Das erste Stichwort ist die Hauptbedeutung und gibt einen kleinen Bonus.
 * (Längen wie in Swift in Zeichen gezählt.)
 */
function punkte(wort: string, begriffe: string[]): number {
  const wortLaenge = [...wort].length
  let beste = 0
  begriffe.forEach((b, i) => {
    let p = 0
    if (b === wort) p = 10                                         // genau gleich
    else if (b.startsWith(wort)) p = 7                             // „tank“ → „tanken“
    else if (wortLaenge >= 3 && b.includes(wort)) p = 4            // „markt“ → „supermarkt“
    else if ([...b].length >= 5 && wort.includes(b)) p = 3         // „restaurantbesuch“ → „restaurant“
    if (p > 0 && i === 0) p += 2
    beste = Math.max(beste, p)
  })
  return beste
}
