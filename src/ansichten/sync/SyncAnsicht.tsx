import { useEffect, useState } from 'react'
import { Check, CircleAlert, ExternalLink, KeyRound, Lock, RefreshCw } from 'lucide-react'
import { Kopf, Sektion, Zeile } from '../../komponenten/Liste'
import { Feld, ZeilenKnopf } from '../../komponenten/Felder'
import { Dialog } from '../../komponenten/Dialog'
import { Sheet } from '../../komponenten/Sheet'
import { LadeAnzeige } from '../../komponenten/LadeAnzeige'
import { abgleichen, ausschalten, einschalten, kontoLesen, tokenErsetzen, useSyncStatus } from '../../sync/sync'
import { dateiLesen, GithubFehler, repoInfo, repoPruefen } from '../../sync/github'
import { DEMO } from '../../daten/demo'
import './sync.css'

const MIN_PASSPHRASE = 8

export function zeitText(zeit: number | null, jetzt = Date.now()): string {
  if (!zeit) return 'Noch nie'
  const sekunden = Math.round((zeit - jetzt) / 1000)
  const rtf = new Intl.RelativeTimeFormat('de', { numeric: 'auto' })
  if (Math.abs(sekunden) < 60) return 'Gerade eben'
  if (Math.abs(sekunden) < 3600) return rtf.format(Math.round(sekunden / 60), 'minute')
  if (Math.abs(sekunden) < 86_400) return rtf.format(Math.round(sekunden / 3600), 'hour')
  return new Date(zeit).toLocaleString('de-DE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
}

export function SyncAnsicht({ zurueck }: { zurueck: () => void }) {
  const status = useSyncStatus()
  return (
    <div className="sync-seite">
      <Kopf titel="Synchronisierung" zurueck={{ text: 'Daten', ausfuehren: zurueck }} />
      {DEMO
        ? <Sektion fuss="Im Demo-Modus wird nichts abgeglichen – so landen nie erfundene Daten in deinem Repository."><Zeile>Synchronisierung ist im Demo-Modus gesperrt.</Zeile></Sektion>
        : status.aktiv ? <Eingeschaltet /> : <Einrichtung />}
    </div>
  )
}

// MARK: Eingeschaltet

function Eingeschaltet() {
  const status = useSyncStatus()
  const [ausfragen, setAusfragen] = useState(false)
  const [tokenOffen, setTokenOffen] = useState(false)
  const [neuerToken, setNeuerToken] = useState('')
  const [kopiert, setKopiert] = useState(false)
  const [, setTakt] = useState(0)

  // „vor 3 Minuten“ aktuell halten
  useEffect(() => {
    const t = setInterval(() => setTakt((n) => n + 1), 30_000)
    return () => clearInterval(t)
  }, [])

  async function tokenKopieren() {
    const konto = await kontoLesen()
    if (!konto) return
    await navigator.clipboard.writeText(konto.token)
    setKopiert(true)
    setTimeout(() => setKopiert(false), 2000)
  }

  return (
    <>
      <Sektion
        titel="Status"
        fuss="Abgeglichen wird beim Öffnen (höchstens alle 15 Minuten), beim Verlassen der App und einige Minuten nach einer Änderung – nicht in Echtzeit."
      >
        <Feld titel="Ziel">
          <span className="sync-ziel"><Lock size={14} /> GitHub · {status.repo}</span>
        </Feld>
        <Feld titel="Letzter Abgleich">{zeitText(status.letzter)}</Feld>
        <Feld titel="Ungesicherte Änderungen">{status.offen ? 'Ja' : 'Keine'}</Feld>
        {status.fehler && (
          <Zeile>
            <span className="sync-fehler"><CircleAlert size={18} /> {status.fehler}</span>
          </Zeile>
        )}
        {!status.fehler && status.meldung && !status.beschaeftigt && (
          <Zeile>
            <span className="sync-ok"><Check size={18} /> {status.meldung}</span>
          </Zeile>
        )}
        <ZeilenKnopf onClick={() => void abgleichen()} deaktiviert={status.beschaeftigt}>
          <RefreshCw size={17} className={status.beschaeftigt ? 'sync-dreht' : ''} />
          {status.beschaeftigt ? 'Wird abgeglichen …' : 'Jetzt synchronisieren'}
        </ZeilenKnopf>
      </Sektion>

      <Sektion
        titel="Weiteres Gerät verbinden"
        fuss="Auf dem anderen Gerät die Web-App öffnen, Daten › Synchronisierung wählen und dasselbe Repository, denselben Token und dieselbe Passphrase eingeben. Vorhandene Daten werden zusammengeführt, nichts wird gelöscht."
      >
        <ZeilenKnopf onClick={() => void tokenKopieren()}>
          {kopiert ? <><Check size={17} /> Kopiert</> : <><KeyRound size={17} /> Token kopieren</>}
        </ZeilenKnopf>
        <ZeilenKnopf onClick={() => { setNeuerToken(''); setTokenOffen(true) }}>Neuen Token eintragen …</ZeilenKnopf>
      </Sektion>

      <Sektion fuss="Die Daten auf diesem Gerät und im Repository bleiben erhalten.">
        <ZeilenKnopf art="rot" onClick={() => setAusfragen(true)}>Synchronisierung ausschalten</ZeilenKnopf>
      </Sektion>

      {ausfragen && (
        <Dialog
          titel="Synchronisierung ausschalten?"
          text="Änderungen auf diesem Gerät werden dann nicht mehr mit deinen anderen Geräten abgeglichen. Token und Passphrase werden auf diesem Gerät vergessen."
          knoepfe={[{ text: 'Ausschalten', destruktiv: true, ausfuehren: () => void ausschalten() }]}
          schliessen={() => setAusfragen(false)}
        />
      )}

      <Sheet
        titel="Neuer Token"
        offen={tokenOffen}
        schliessen={() => setTokenOffen(false)}
        aktion={{
          text: 'Sichern',
          deaktiviert: neuerToken.trim().length < 20,
          ausfuehren: () => {
            setTokenOffen(false)
            void tokenErsetzen(neuerToken)
          },
        }}
      >
        <Sektion fuss="Zum Beispiel, wenn der alte Token abgelaufen ist. Repository und Passphrase bleiben gleich.">
          <Zeile>
            <input
              className="eingabe" type="password" placeholder="github_pat_…" autoComplete="off" spellCheck={false}
              value={neuerToken} onChange={(e) => setNeuerToken(e.target.value)}
            />
          </Zeile>
        </Sektion>
      </Sheet>
    </>
  )
}

// MARK: Einrichtung

type Test =
  | { art: 'ok'; privat: boolean; dateiDa: boolean }
  | { art: 'fehler'; text: string }

function Einrichtung() {
  const [repo, setRepo] = useState('')
  const [token, setToken] = useState('')
  const [passphrase, setPassphrase] = useState('')
  const [wiederholung, setWiederholung] = useState('')
  const [test, setTest] = useState<Test | null>(null)
  const [laden, setLaden] = useState<string | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)

  const repoName = repoPruefen(repo)
  const zugangVollstaendig = repoName !== null && token.trim().length >= 20

  // Nach jeder Änderung an Repository/Token muss neu getestet werden
  useEffect(() => setTest(null), [repo, token])

  async function testen() {
    if (!repoName) return
    setLaden('Verbindung wird geprüft …')
    setFehler(null)
    try {
      const konto = { repo: repoName, token }
      const info = await repoInfo(konto)
      if (!info.schreiben) throw new GithubFehler('zugang', 'Der Token darf dieses Repository nur lesen.')
      const datei = await dateiLesen(konto)
      setTest({ art: 'ok', privat: info.privat, dateiDa: datei !== null })
    } catch (e) {
      setTest({ art: 'fehler', text: e instanceof Error ? e.message : 'Verbindung fehlgeschlagen.' })
    } finally {
      setLaden(null)
    }
  }

  const ersteinrichtung = test?.art === 'ok' && !test.dateiDa
  const passphraseOk =
    passphrase.length >= MIN_PASSPHRASE && (!ersteinrichtung || passphrase === wiederholung)
  const bereit = test?.art === 'ok' && test.privat && passphraseOk

  async function einschaltenKlick() {
    if (!repoName || !bereit) return
    setLaden(ersteinrichtung ? 'Daten werden verschlüsselt und hochgeladen …' : 'Daten werden zusammengeführt …')
    setFehler(null)
    try {
      await einschalten({ repo: repoName, token: token.trim(), passphrase })
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Einschalten fehlgeschlagen.')
    } finally {
      setLaden(null)
    }
  }

  return (
    <>
      <Sektion fuss="Ohne eigenen Server: Deine Daten liegen verschlüsselt in einem privaten GitHub-Repository und werden von dort mit deinen anderen Geräten abgeglichen. GitHub sieht nur unlesbare Daten.">
        <Zeile>
          <span className="sync-intro">
            <Lock size={22} />
            <span>Automatisch abgleichen zwischen iPhone und Mac</span>
          </span>
        </Zeile>
      </Sektion>

      <Sektion
        titel="1. Privates Repository"
        fuss={<>Name zum Beispiel <b>finanzplaner-daten</b>, Sichtbarkeit <b>Private</b>. Nur einmal nötig – weitere Geräte verwenden dasselbe.</>}
      >
        <a className="zeile zeile-knopf sync-link" href="https://github.com/new" target="_blank" rel="noreferrer">
          Repository auf GitHub anlegen <ExternalLink size={16} />
        </a>
      </Sektion>

      <Sektion
        titel="2. Zugangs-Token"
        fuss={<>„Fine-grained token“ erstellen: bei <b>Repository access</b> „Only select repositories“ und das Daten-Repository wählen, bei <b>Permissions › Contents</b> „Read and write“. Ablaufdatum möglichst spät – danach hier einen neuen Token eintragen.</>}
      >
        <a className="zeile zeile-knopf sync-link" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">
          Token auf GitHub erstellen <ExternalLink size={16} />
        </a>
      </Sektion>

      <Sektion titel="3. Verbinden">
        <Feld titel="Repository">
          <input
            className="eingabe" placeholder="name/finanzplaner-daten" autoCapitalize="off" autoCorrect="off" spellCheck={false}
            value={repo} onChange={(e) => setRepo(e.target.value)}
          />
        </Feld>
        <Feld titel="Token">
          <input
            className="eingabe" type="password" placeholder="github_pat_…" autoComplete="off" spellCheck={false}
            value={token} onChange={(e) => setToken(e.target.value)}
          />
        </Feld>
        <ZeilenKnopf onClick={() => void testen()} deaktiviert={!zugangVollstaendig || laden !== null}>
          Verbindung testen
        </ZeilenKnopf>
        {test?.art === 'fehler' && (
          <Zeile><span className="sync-fehler"><CircleAlert size={18} /> {test.text}</span></Zeile>
        )}
        {test?.art === 'ok' && (
          <>
            <Zeile><span className="sync-ok"><Check size={18} /> Repository erreichbar, Schreiben erlaubt</span></Zeile>
            {test.privat ? (
              <Zeile><span className="sync-ok"><Check size={18} /> Repository ist privat</span></Zeile>
            ) : (
              <Zeile><span className="sync-fehler"><CircleAlert size={18} /> Das Repository ist öffentlich. Bitte auf GitHub unter Settings › Danger Zone auf „Private“ stellen und erneut testen.</span></Zeile>
            )}
            <Zeile>
              <span className="zweit klein">
                {test.dateiDa
                  ? 'Im Repository liegen schon Daten eines anderen Geräts – sie werden mit den Daten hier zusammengeführt.'
                  : 'Noch keine Daten im Repository – dieses Gerät legt sie an.'}
              </span>
            </Zeile>
          </>
        )}
      </Sektion>

      {test?.art === 'ok' && test.privat && (
        <Sektion
          titel="4. Passphrase"
          fuss={ersteinrichtung
            ? 'Damit werden die Daten verschlüsselt. Auf allen Geräten dieselbe verwenden. Ohne sie sind die Daten im Repository nicht lesbar – gut aufbewahren (die Daten auf deinen Geräten bleiben auch dann erhalten).'
            : 'Dieselbe Passphrase wie auf deinem anderen Gerät.'}
        >
          <Feld titel="Passphrase">
            <input
              className="eingabe" type="password" autoComplete="new-password" placeholder={`mind. ${MIN_PASSPHRASE} Zeichen`}
              value={passphrase} onChange={(e) => setPassphrase(e.target.value)}
            />
          </Feld>
          {ersteinrichtung && (
            <Feld titel="Wiederholen">
              <input
                className="eingabe" type="password" autoComplete="new-password"
                value={wiederholung} onChange={(e) => setWiederholung(e.target.value)}
              />
            </Feld>
          )}
          {ersteinrichtung && wiederholung.length > 0 && passphrase !== wiederholung && (
            <Zeile><span className="rot klein">Die Passphrasen stimmen nicht überein.</span></Zeile>
          )}
          {fehler && <Zeile><span className="sync-fehler"><CircleAlert size={18} /> {fehler}</span></Zeile>}
          <ZeilenKnopf onClick={() => void einschaltenKlick()} deaktiviert={!bereit || laden !== null}>
            Synchronisierung einschalten
          </ZeilenKnopf>
        </Sektion>
      )}

      <LadeAnzeige text={laden} />
    </>
  )
}
