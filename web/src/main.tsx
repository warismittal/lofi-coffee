import { createRoot } from 'react-dom/client'
import App from './App'
import { player } from './audio/player'
import { getState, setState } from './state/store'
import type { Theme } from './state/store'
import './styles.css'

// one palette for the whole site
document.documentElement.dataset.lc = 'plum'
setState({ theme: 'plum' as Theme })

// handy in devtools: lofi.state(), lofi.player
;(window as unknown as { lofi: unknown }).lofi = { state: getState, player }

createRoot(document.getElementById('root')!).render(<App />)
