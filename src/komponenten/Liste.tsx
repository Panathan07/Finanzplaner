import type { ReactNode } from 'react'

/** Gruppierte Liste im iOS-Stil (wie `Liste`/`Section` in der Swift-App). */
export function Sektion({ titel, fuss, children }: { titel?: string; fuss?: ReactNode; children: ReactNode }) {
  return (
    <section className="sektion">
      {titel && <h2 className="sektion-titel">{titel}</h2>}
      <div className="sektion-inhalt">{children}</div>
      {fuss && <p className="sektion-fuss">{fuss}</p>}
    </section>
  )
}

export function Zeile({ children, onClick }: { children: ReactNode; onClick?: () => void }) {
  if (onClick) {
    return (
      <button className="zeile zeile-knopf" onClick={onClick}>
        {children}
      </button>
    )
  }
  return <div className="zeile">{children}</div>
}

/** Seitenkopf mit großem Titel */
export function Kopf({ titel, rechts }: { titel: string; rechts?: ReactNode }) {
  return (
    <header className="kopf">
      <h1>{titel}</h1>
      {rechts && <div className="kopf-rechts">{rechts}</div>}
    </header>
  )
}

/** Leerer Zustand (wie ContentUnavailableView) */
export function Leer({ symbol, titel, text }: { symbol: ReactNode; titel: string; text: string }) {
  return (
    <div className="leer">
      <div className="leer-symbol">{symbol}</div>
      <h3>{titel}</h3>
      <p>{text}</p>
    </div>
  )
}
