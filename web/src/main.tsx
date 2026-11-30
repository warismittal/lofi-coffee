import { createRoot } from 'react-dom/client'
import App from './App'
import { player } from './audio/player'
import { getState } from './state/store'
import './styles.css'

// handy in devtools: lofi.state(), lofi.player
;(window as unknown as { lofi: unknown }).lofi = { state: getState, player }

createRoot(document.getElementById('root')!).render(<App />)
