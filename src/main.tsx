import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'

// Vom Home-Bildschirm gestartet (iPhone): iOS meldet oben keinen Sicherheitsabstand, zeichnet aber
// unter der Statusleiste einen Weichzeichner über den oberen Rand der App – dort Platz lassen
const webApp = (navigator as { standalone?: boolean }).standalone || matchMedia('(display-mode: standalone)').matches
if (webApp && navigator.maxTouchPoints > 0) {
  document.documentElement.classList.add('web-app')
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
