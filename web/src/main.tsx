import { createRoot } from 'react-dom/client'
import App from './App'
import { player } from './audio/player'
import { getState, setState } from './state/store'
import type { Theme } from './state/store'
import './styles.css'

// paint the right palette before anything renders (the intro curtains included):
// your saved choice, else coffee house by day and opening night after five
{
  let saved: string | null = null
  try { saved = localStorage.getItem('lofi.theme') } catch { /* storage blocked */ }
  const h = new Date().getHours()
  const theme = (saved || (h >= 5 && h < 17 ? 'creme' : 'crimson')) as Theme
  document.documentElement.dataset.lc = theme
  setState({ theme })
}

// handy in devtools: lofi.state(), lofi.player
;(window as unknown as { lofi: unknown }).lofi = { state: getState, player }

createRoot(document.getElementById('root')!).render(<App />)
