/**
 * Demo-Modus: Mit `?demo` in der Adresse öffnet die App eine eigene Datenbank (`finanzplaner-demo`) mit
 * erfundenen Daten – zum Ausprobieren und für Browser-Tests, ohne die eigenen Daten anzufassen.
 * Synchronisierung ist dort gesperrt, damit nie Demo-Daten in das echte Repository gelangen.
 */
export const DEMO: boolean = typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo')

/** Adresse der App mit bzw. ohne Demo-Modus */
export function demoAdresse(an: boolean): string {
  return an ? `${location.pathname}?demo` : location.pathname
}
