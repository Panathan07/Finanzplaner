/** Kategorie-Vorschlag: Stichwort-Themen (Händler und typische Begriffe je Kategorie) */
import { type BuchungsTyp } from '../../daten/modelle'
import { laenge, normalisiert } from './hilfen'

/** Passt ein Stichwort zur Bezeichnung? Kurze Stichwörter (z. B. „dm“) nur als ganzes Wort. */
/**
 * Alle Zeichenfolgen, unter denen ein einzelnes Stichwort zu den Wörtern passen kann (wie in `passt`):
 * die Wörter selbst, ihre Anfänge ab 4 und ihre Teilstücke ab 8 Zeichen.
 */
export function stichwortSchluessel(woerter: readonly string[]): Set<string> {
  const schluessel = new Set<string>()
  for (const w of woerter) {
    schluessel.add(w)
    const z = Array.from(w)
    for (let i = 4; i < z.length; i++) schluessel.add(z.slice(0, i).join(''))
    for (let von = 1; von + 8 <= z.length; von++) for (let bis = von + 8; bis <= z.length; bis++) schluessel.add(z.slice(von, bis).join(''))
  }
  return schluessel
}

/** Länge der Stichwörter einmal merken – `passt` läuft beim Import für jeden Umsatz über alle Stichwörter */
const laengen = new Map<string, number>()
function stichwortLaenge(s: string): number {
  let n = laengen.get(s)
  if (n === undefined) laengen.set(s, (n = laenge(s)))
  return n
}

export function passt(s: string, woerter: string[], text: string): boolean {
  if (s.includes(' ')) return (' ' + text + ' ').includes(' ' + s + ' ') || text.startsWith(s + ' ') || text === s
  const n = stichwortLaenge(s)
  return woerter.some(
    (w) =>
      w === s ||
      (n >= 4 && w.startsWith(s)) || // „tanken“ → „tankstelle“ (über „tank“)
      (n >= 8 && w.includes(s)), // „biosupermarkt“ → „supermarkt“ (erst ab 8 Buchstaben)
  )
}

/** Wörter, die nichts über die Kategorie verraten */
export const FUELLWOERTER: ReadonlySet<string> = new Set(
  `und oder für fur von vom mit bei beim zum zur der die das den dem des ein eine einen einem einer
  im in am an auf aus nach zu bis über uber unter vor ohne gegen pro per via ich du er sie es wir ihr mein meine dein deine
  euro eur zahlung rechnung betrag kauf gekauft bezahlt bezahlung überweisung uberweisung lastschrift dauerauftrag
  monat monatlich woche wöchentlich jahr jährlich heute gestern morgen
  januar februar märz marz april mai juni juli august september oktober november dezember
  jan feb mär apr jun jul aug sep sept okt nov dez
  montag dienstag mittwoch donnerstag freitag samstag sonntag
  neu neue neuer alt sonstiges sonstige diverses rest teil anteil mal noch nochmal wieder etwas sachen zeug kram`
    .split(/[ \n]+/)
    .filter((w) => w !== '')
    .map(normalisiert),
)

export interface Thema {
  /** Name, unter dem die Kategorie angelegt wird */
  name: string
  typ: BuchungsTyp
  /** Lucide-Symbol */
  symbol: string
  /** Andere Namen (normalisiert), unter denen es die Kategorie schon geben könnte */
  andereNamen: string[]
  /** Stichwörter (normalisiert) */
  stichwoerter: string[]
}

export function themaPasstZu(thema: Thema, kategorieName: string): boolean {
  return kategorieName === normalisiert(thema.name) || thema.andereNamen.includes(kategorieName)
}

export function thema(name: string, typ: BuchungsTyp, symbol: string, andere: string, stichwoerter: string): Thema {
  const liste = (s: string) => s.split(',').map(normalisiert).map((x) => x.trim()).filter((x) => x !== '')
  return { name, typ, symbol, andereNamen: liste(andere), stichwoerter: liste(stichwoerter) }
}

/**
 * Themen mit Stichwörtern – vollständig aus Swift übernommen (Symbole als Lucide-Namen).
 * Stichwörter mit Leerzeichen („deutsche bahn“) müssen als ganze Wortfolge vorkommen.
 */
export const THEMEN: readonly Thema[] = [
  thema("Lebensmittel", 'Ausgabe', 'shopping-cart', "einkauf,einkaufen,supermarkt,essen,nahrung,lebensmitteleinkauf,wocheneinkauf",
    `lebensmittel,supermarkt,rewe,edeka,aldi,aldi süd,aldi nord,lidl,netto,penny,kaufland,norma,globus,tegut,denns,alnatura,
bio company,basic,marktkauf,nahkauf,spar,billa,hofer,coop,migros,hit,famila,combi,wasgau,feneberg,v-markt,real,
e center,e-center,asia markt,asiamarkt,orientmarkt,bäcker,bäckerei,backshop,brot,brötchen,metzger,metzgerei,fleischerei,
wochenmarkt,markt,hofladen,gemüsehändler,obst,gemüse,obstladen,einkauf,einkaufen,wocheneinkauf,getränke,getränkemarkt,
getränke hoffmann,trinkgut,mineralwasser,sprudel,wasserkasten,getränkekiste,milch,eier,käse,wurst,fleisch,nudeln,
kiosk,späti,spätkauf,tankstellenshop,flink,picnic,knuspr,getir,rewe lieferservice,
kartoffeln,kartoffel,äpfel,apfel,bananen,banane,orangen,beeren,blaubeeren,erdbeeren,himbeeren,trauben,tomaten,
gurke,gurken,salat,paprika,zwiebeln,karotten,möhren,brokkoli,pilze,avocado,zitronen,reis,mehl,zucker,salz,öl,
olivenöl,butter,margarine,joghurt,quark,sahne,frischkäse,mozzarella,aufschnitt,schinken,hähnchen,hackfleisch,
fisch,lachs,thunfisch,tofu,müsli,haferflocken,cornflakes,marmelade,honig,nutella,kaffeebohnen,kaffeepulver,tee,
saft,cola,limo,limonade,chips,schokolade,süßigkeiten,kekse,gummibärchen,tiefkühlpizza,tiefkühl,konserven
`),  // SF: cart
  thema("Restaurant", 'Ausgabe', 'utensils', "essen gehen,auswärts essen,gastronomie,ausgehen,essen,café,cafe,lieferdienst,takeaway",
    `restaurant,pizza,pizzeria,döner,dürüm,lahmacun,kebab,falafel,burger,mcdonalds,mcdonald,mces,burger king,kfc,subway,
five guys,hans im glück,peter pane,vapiano,l'osteria,osteria,block house,nordsee,dean & david,domino's,dominos,
call a pizza,joey's,backwerk,kamps,ditsch,currywurst,pommes,imbiss,snack,sushi,ramen,pho,thai,inder,indisch,
italiener,grieche,mexikaner,chinese,asiate,vietnamese,tapas,steakhouse,steak,food truck,foodtruck,kantine,mensa,
café,cafe,kaffee,cappuccino,latte,starbucks,coffee,tchibo,bistro,trattoria,brunch,frühstück,mittagessen,abendessen,
essen gehen,essen bestellt,lieferando,wolt,uber eats,take away,to go,bubble tea,eis,eisdiele,eiscafé,crêpes,waffel,
gastro,gastronomie,gaststätte,gasthaus,gasthof,wirtshaus,kneipe,biergarten,brauhaus,systemgastronomie
`),  // SF: fork.knife
  thema("Transport", 'Ausgabe', 'car', "auto,mobilität,verkehr,fahrtkosten,fahrten,tanken,öpnv,fahrkarten",
    `tanken,tankstelle,benzin,diesel,e10,aral,shell,esso,avia,star tankstelle,deutsche bahn,bahn,db,bahncard,ice,
regionalbahn,s-bahn,u-bahn,straßenbahn,tram,deutschlandticket,deutschland-ticket,fahrkarte,fahrschein,einzelfahrschein,
monatskarte,jahreskarte,bvg,mvg,hvv,vbb,vrs,kvb,vrr,rmv,vvs,öpnv,bus,taxi,uber,bolt,freenow,free now,flixbus,flixtrain,
parken,parkhaus,parkplatz,parkticket,parkschein,maut,vignette,carsharing,share now,miles,sixt,sixt share,tier,lime,
voi,nextbike,call a bike,werkstatt,autowerkstatt,inspektion,ölwechsel,tüv,hu,reifen,reifenwechsel,autowäsche,
waschanlage,adac,ladestation,laden e-auto,ionity,fahrrad,fahrradreparatur,fahrradladen
`),  // SF: car
  thema("Miete", 'Ausgabe', 'house', "wohnen,wohnung,miete & wohnen",
    `miete,kaltmiete,warmmiete,mietzahlung,mietrate,hausgeld,untermiete,wg,wg-zimmer,wohnheim,studentenwohnheim,garage,stellplatz`),  // SF: house
  thema("Nebenkosten", 'Ausgabe', 'zap', "energie,strom,strom & gas,wohnnebenkosten,nebenkosten wohnung",
    `strom,stromrechnung,stromabschlag,gas,gasrechnung,heizung,heizkosten,fernwärme,wasser,wasserrechnung,stadtwerke,
vattenfall,eon,e.on,enbw,rwe,lichtblick,tibber,octopus energy,yello,eprimo,naturstrom,nebenkosten,
nebenkostenabrechnung,nebenkostennachzahlung,rundfunkbeitrag,rundfunk,gez,müllabfuhr,abfall,schornsteinfeger
`),  // SF: bolt
  thema("Handy & Internet", 'Ausgabe', 'wifi', "internet,handy,telefon,mobilfunk,kommunikation,handyvertrag",
    `internet,dsl,glasfaser,kabel internet,wlan,router,telekom,vodafone,o2,1&1,congstar,aldi talk,fraenk,winsim,
simyo,klarmobil,lebara,lycamobile,freenet,handy,handyvertrag,handyrechnung,mobilfunk,telefon,prepaid,
guthaben,aufladen,datenvolumen,sim
`),  // SF: wifi
  thema("Abos", 'Ausgabe', 'repeat', "abonnements,abo,streaming,mitgliedschaften,digitale abos",
    `abo,abonnement,netflix,spotify,spotify premium,deezer,tidal,disney+,disney,amazon prime,prime,prime video,
apple music,apple tv,apple one,icloud,icloud+,youtube premium,dazn,sky,wow,joyn,rtl+,paramount+,crunchyroll,
magenta tv,waipu,zattoo,audible,kindle unlimited,storytel,xbox game pass,game pass,playstation plus,ps plus,
nintendo online,chatgpt,openai,claude,adobe,microsoft 365,office 365,dropbox,google one,notion,github,1password,
nordvpn,vpn,duolingo,headspace,strava,patreon,twitch,onlyfans,linkedin premium,tinder,bumble,parship,
zeitung,zeitschrift,spiegel,zeit online,faz,süddeutsche,bild plus
`),  // SF: repeat
  thema("Versicherung", 'Ausgabe', 'shield', "versicherungen,krankenkasse",
    `versicherung,haftpflicht,haftpflichtversicherung,hausrat,hausratversicherung,kfz-versicherung,autoversicherung,
berufsunfähigkeit,rechtsschutz,unfallversicherung,lebensversicherung,zahnzusatz,reiseversicherung,
auslandskrankenversicherung,handyversicherung,krankenkasse,krankenversicherung,tk,aok,barmer,dak,ikk,
allianz,huk,huk-coburg,huk24,axa,ergo,debeka,generali,signal iduna,gothaer,r+v,devk,wgv,cosmosdirekt,check24
`),  // SF: shield
  thema("Kleidung", 'Ausgabe', 'shirt', "mode,klamotten,bekleidung,schuhe,fashion",
    `kleidung,klamotten,h&m,zara,primark,c&a,zalando,about you,uniqlo,deichmann,snipes,peek & cloppenburg,p&c,
s.oliver,esprit,tk maxx,kik,adidas,nike,puma,new yorker,bershka,pull&bear,mango,asos,jack & jones,only,
humana,second hand,schuhe,jacke,hose,jeans,pullover,t-shirt,shirt,hemd,kleid,mantel,sneaker,stiefel,
unterwäsche,socken,gürtel,mütze,schal,handschuhe,tasche,rucksack,badehose,bikini
`),  // SF: tshirt
  thema("Gesundheit", 'Ausgabe', 'briefcase-medical', "medizin,arzt,ärzte,apotheke,gesundheitskosten",
    `apotheke,arzt,ärztin,zahnarzt,hausarzt,frauenarzt,hautarzt,augenarzt,medikament,medikamente,tabletten,rezept,
zuzahlung,physio,physiotherapie,ergotherapie,osteopath,heilpraktiker,psychotherapie,therapie,massage,optiker,
fielmann,apollo,brille,kontaktlinsen,hörgerät,krankenhaus,labor,impfung,zahnreinigung,vitamine,
nahrungsergänzung,docmorris,shop apotheke,medpex
`),  // SF: cross.case
  thema("Drogerie", 'Ausgabe', 'sparkles', "körperpflege,hygiene,pflege,kosmetik,beauty",
    `dm,rossmann,budni,müller drogerie,drogerie,douglas,flaconi,parfum,parfüm,kosmetik,make-up,makeup,shampoo,
duschgel,seife,zahnpasta,zahnbürste,deo,rasierer,rasierklingen,sonnencreme,creme,hautpflege,nagellack,
friseur,frisör,haarschnitt,barber,barbier,kosmetikstudio,nagelstudio,waxing,tampons,binden
`),  // SF: bubbles.and.sparkles
  thema("Freizeit", 'Ausgabe', 'gamepad-2', "unterhaltung,hobby,hobbys,spaß,ausgehen,freizeitaktivitäten",
    `kino,cinemaxx,cineplex,uci,konzert,konzertkarte,theater,theaterkarte,oper,musical,comedy,kabarett,museum,
ausstellung,zoo,tierpark,aquarium,schwimmbad,freibad,hallenbad,therme,sauna,bowling,minigolf,kartbahn,gokart,
lasertag,escape room,trampolinpark,kletterpark,freizeitpark,europapark,phantasialand,festival,ausflug,eintritt,
eventim,ticketmaster,zirkus,kirmes,jahrmarkt,volksfest,oktoberfest,weihnachtsmarkt,steam,playstation,xbox,gamestop,
nintendo,switch,videospiel,spiel,brettspiel,lego,puzzle,basteln,malen,fotografie,gitarre,musikinstrument,
thomann,club,party,disco,bar,kneipe,cocktail,bier,shisha,shishabar
`),  // SF: gamecontroller
  thema("Sport", 'Ausgabe', 'dumbbell', "fitness,fitnessstudio,verein,sportverein",
    `fitness,fitnessstudio,gym,mcfit,clever fit,fitx,john reed,urban sports,urban sports club,wellpass,egym,
sportverein,verein,vereinsbeitrag,yoga,pilates,crossfit,kampfsport,boxen,klettern,bouldern,boulderhalle,
schwimmen,tennis,squash,padel,golf,ski,skipass,skiverleih,laufen,marathon,sport,sportschuhe,laufschuhe,
decathlon,intersport,sportscheck,protein,proteinpulver
`),  // SF: figure.run
  thema("Haushalt", 'Ausgabe', 'sofa', "wohnung einrichten,einrichtung,möbel,baumarkt,garten,haus & garten",
    `ikea,baumarkt,obi,hornbach,bauhaus,toom,hagebau,globus baumarkt,möbel,poco,roller,xxxlutz,höffner,porta,
haushalt,haushaltswaren,putzmittel,reinigungsmittel,spülmittel,spülmaschinentabs,waschmittel,weichspüler,
müllbeutel,toilettenpapier,klopapier,küchenrolle,staubsauger,staubsaugerbeutel,geschirr,besteck,topf,pfanne,
bettwäsche,handtuch,handtücher,lampe,glühbirne,leuchtmittel,batterien,werkzeug,schrauben,dübel,wandfarbe,
deko,dekoration,kerzen,depot,action,tedi,woolworth,søstrene grene,pflanze,pflanzen,blumenerde,gartencenter,
dehner,pflanzen kölle,kaffeemaschine,wasserkocher,schlüssel,schlüsseldienst,umzug,umzugskartons,reinigung
`),  // SF: sofa
  thema("Technik", 'Ausgabe', 'monitor', "elektronik,computer,technik & elektronik,gadgets",
    `media markt,mediamarkt,saturn,cyberport,notebooksbilliger,alternate,conrad,galaxus,apple store,samsung,
elektronik,laptop,notebook,macbook,computer,pc,monitor,bildschirm,tastatur,maus,drucker,druckerpatrone,toner,
festplatte,ssd,usb-stick,ladekabel,kabel,ladegerät,powerbank,handyhülle,displayschutz,kopfhörer,airpods,
lautsprecher,smartwatch,apple watch,tablet,ipad,iphone,smartphone,handy kaufen,fernseher,tv,konsole,kamera,
reparatur,handyreparatur,displayreparatur,software,app store,google play,in-app
`),  // SF: desktopcomputer
  thema("Online-Shopping", 'Ausgabe', 'package', "shopping,onlineshopping,bestellungen,online bestellt",
    `amazon,ebay,otto,temu,shein,aliexpress,etsy,wish,paypal,bestellung,online bestellt,versandhandel`),  // SF: shippingbox
  thema("Post & Versand", 'Ausgabe', 'mail', "post,versand,porto",
    `dhl,hermes,dpd,gls,ups,fedex,deutsche post,post,porto,briefmarke,briefmarken,paket,päckchen,einschreiben,versand,rücksendung`),  // SF: envelope
  thema("Bildung", 'Ausgabe', 'book', "studium,uni,schule,weiterbildung,bücher,ausbildung",
    `buch,bücher,ebook,thalia,hugendubel,kurs,onlinekurs,udemy,coursera,masterclass,linkedin learning,uni,
universität,hochschule,semesterbeitrag,semesterticket,studiengebühr,studiengebühren,prüfungsgebühr,schule,
schulbedarf,schulbücher,nachhilfe,fahrschule,führerschein,sprachkurs,vhs,volkshochschule,skript,lehrbuch,
fernstudium,bibliothek,schreibwaren,mcpaper,collegeblock,stifte,taschenrechner
`),  // SF: book
  thema("Reisen", 'Ausgabe', 'plane', "urlaub,reise,ferien,reisekosten",
    `hotel,airbnb,booking,booking.com,expedia,check24 reisen,tui,lastminute,opodo,skyscanner,flug,flugticket,
lufthansa,ryanair,eurowings,easyjet,condor,wizz air,urlaub,reise,ferienwohnung,ferienhaus,hostel,
jugendherberge,camping,campingplatz,kreuzfahrt,mietwagen,koffer,gepäck,visum,sightseeing,stadtführung,souvenir
`),  // SF: airplane
  thema("Geschenke", 'Ausgabe', 'gift', "geschenk,präsente",
    `geschenk,geschenke,geburtstagsgeschenk,weihnachtsgeschenk,hochzeitsgeschenk,mitbringsel,blumen,blumenstrauß,
gutschein,geschenkgutschein,valentinstag,muttertag,vatertag,adventskalender,präsent
`),  // SF: gift
  thema("Kinder", 'Ausgabe', 'baby', "kind,baby,familie",
    `kita,kindergarten,krippe,tagesmutter,hort,kitagebühr,windeln,babynahrung,babyone,mytoys,spielzeug,
kinderkleidung,kinderwagen,babysitter,klassenfahrt,schulausflug,kinderarzt
`),  // SF: figure.and.child.holdinghands
  thema("Haustier", 'Ausgabe', 'paw-print', "haustiere,tier,tiere,hund,katze",
    `tierarzt,futter,katzenfutter,hundefutter,fressnapf,zooplus,das futterhaus,haustier,hundesteuer,katzenstreu,hundeschule,tierversicherung`),  // SF: pawprint
  thema("Spenden", 'Ausgabe', 'heart', "spende,wohltätigkeit,gemeinnützig",
    `spende,spenden,unicef,wikipedia,rotes kreuz,drk,greenpeace,ärzte ohne grenzen,tafel,kollekte,caritas,
diakonie,brot für die welt,misereor,sos kinderdorf,wwf,nabu,amnesty,peta,betterplace,gofundme,crowdfunding
`),  // SF: heart
  thema("Sparen", 'Ausgabe', 'piggy-bank', "sparen,rücklagen,investieren,geldanlage,anlage",
    `sparen,sparplan,etf-sparplan,sparkonto,sparbuch,tagesgeld,festgeld,depot,etf,aktie,aktien,fonds,
trade republic,scalable,scalable capital,comdirect,consorsbank,ing,bausparvertrag,vermögenswirksame leistungen,
altersvorsorge,riester,rücklage,notgroschen,krypto,bitcoin
`),  // SF: eurosign.circle
  thema("Kredit & Raten", 'Ausgabe', 'credit-card', "kredit,raten,schulden,finanzierung",
    `kredit,kreditrate,rate,ratenzahlung,ratenkauf,darlehen,tilgung,finanzierung,klarna,paypal ratenzahlung,
kreditkarte,kreditkartenabrechnung,studienkredit,kfw,bafög rückzahlung,schulden,inkasso,mahnung
`),  // SF: creditcard
  thema("Bargeld", 'Ausgabe', 'banknote', "barabhebung,abhebungen",
    `bargeld,geldautomat,abhebung,bargeldabhebung,barabhebung,atm,auszahlung bar,cash`),  // SF: banknote
  thema("Steuern & Gebühren", 'Ausgabe', 'landmark', "steuern,gebühren,behörde,amt,bank,bankgebühren",
    `steuer,steuern,finanzamt,einkommensteuer,steuernachzahlung,kfz-steuer,grundsteuer,zweitwohnsitzsteuer,
gebühr,gebühren,bürgeramt,personalausweis,reisepass,passbild,ummeldung,zulassungsstelle,kfz-zulassung,
bußgeld,strafzettel,verwarngeld,blitzer,notar,anwalt,gericht,kontoführung,kontoführungsgebühr,bankgebühren,
dispozinsen,überziehungszinsen,mahngebühr,jahresgebühr
`),  // SF: building.columns
  thema("Gehalt", 'Einnahme', 'banknote', "lohn,einkommen,arbeit,gehälter",
    `gehalt,lohn,nettolohn,nettogehalt,monatsgehalt,gehaltszahlung,lohnzahlung,lohnabrechnung,entgelt,bezüge,
besoldung,arbeitgeber,ausbildungsvergütung,weihnachtsgeld,urlaubsgeld,bonus,prämie,sonderzahlung,überstunden
`),  // SF: banknote
  thema("Nebenjob", 'Einnahme', 'briefcase', "minijob,nebenverdienst,werkstudent,freelance,selbstständig",
    `nebenjob,minijob,werkstudent,werkstudentenjob,hiwi,studentenjob,ferienjob,freelance,freiberuflich,
selbstständig,honorar,provision,auftrag,kunde,projekt,aushilfe,babysitten,nachhilfe gegeben,trinkgeld,
rechnung bezahlt,gig,kellnern,lieferfahrer
`),  // SF: briefcase
  thema("Geschenk", 'Einnahme', 'gift', "geschenke,geldgeschenk",
    `geschenk,geldgeschenk,geburtstag,weihnachten,ostern,taschengeld,oma,opa,eltern,mama,papa,patenonkel,patentante,
konfirmation,kommunion,jugendweihe,hochzeit,erbe,erbschaft
`),  // SF: gift
  thema("Erstattung", 'Einnahme', 'undo-2', "erstattungen,rückzahlung,rückerstattungen",
    `erstattung,rückerstattung,rückzahlung,rückbuchung,gutschrift,retoure,rücksendung,steuererstattung,
steuerrückzahlung,cashback,pfand,flaschenpfand,zurück,zurückgezahlt,auslage,auslagen,splitwise,paypal von,
reisekosten,fahrtkostenerstattung,spesen,kaution,mietkaution,versicherungsleistung,schadenersatz,entschädigung,
fluggastrechte,nebenkostenguthaben,guthaben
`),  // SF: arrow.uturn.backward.circle
  thema("Zinsen & Dividenden", 'Einnahme', 'percent', "zinsen,dividenden,kapitalerträge,investitionen",
    `zinsen,zins,dividende,dividenden,ausschüttung,etf,tagesgeld,festgeld,kapitalertrag,kursgewinn,aktienverkauf,krypto,
ertragsgutschrift,dividendengutschrift,ertragsausschüttung,erträgnisgutschrift,ertrag`),  // SF: percent
  thema("Zuschüsse", 'Einnahme', 'landmark', "förderung,unterstützung,sozialleistungen,staatliche leistungen",
    `bafög,kindergeld,wohngeld,stipendium,deutschlandstipendium,unterhalt,elterngeld,mutterschaftsgeld,krankengeld,
arbeitslosengeld,alg,bürgergeld,grundsicherung,sozialhilfe,jobcenter,arbeitsagentur,familienkasse,
berufsausbildungsbeihilfe,bab,zuschuss,förderung,energiepauschale
`),  // SF: building.columns
  thema("Rente", 'Einnahme', 'person-standing', "pension,altersvorsorge",
    `rente,altersrente,betriebsrente,pension,ruhegehalt,witwenrente,waisenrente,deutsche rentenversicherung`),  // SF: figure.walk
  thema("Verkauf", 'Einnahme', 'tag', "verkäufe,flohmarkt",
    `verkauf,verkauft,kleinanzeigen,ebay kleinanzeigen,ebay verkauf,vinted,flohmarkt,momox,rebuy,wallapop,
willhaben,marketplace,facebook marketplace,autoverkauf
`),  // SF: tag
  thema("Mieteinnahmen", 'Einnahme', 'house', "vermietung,miete erhalten",
    `miete,mieteinnahme,mieteinnahmen,untervermietung,untermieter,vermietung,airbnb einnahme`),  // SF: house
]
