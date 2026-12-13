/**
 * Fängt Fehler beim Zeichnen einer Seite ab: statt einer weißen App erscheint ein Hinweis mit „Erneut versuchen“.
 * Die Daten bleiben unberührt.
 */
import { Component, type ReactNode } from 'react'

export class Fehlergrenze extends Component<{ children: ReactNode }, { fehler: Error | null }> {
  state: { fehler: Error | null } = { fehler: null }

  static getDerivedStateFromError(fehler: Error) {
    return { fehler }
  }

  componentDidCatch(fehler: Error) {
    console.error(fehler)
  }

  render() {
    if (!this.state.fehler) return this.props.children
    return (
      <div className="fehlergrenze">
        <h2>Diese Seite hatte einen Fehler</h2>
        <p className="zweit">Deine Daten sind nicht betroffen. Versuch es noch einmal – hilft das nicht, lade die App neu.</p>
        <p className="klein zweit fehlergrenze-text">{this.state.fehler.message}</p>
        <div className="fehlergrenze-knoepfe">
          <button className="link fett" onClick={() => this.setState({ fehler: null })}>Erneut versuchen</button>
          <button className="link" onClick={() => location.reload()}>App neu laden</button>
        </div>
      </div>
    )
  }
}
