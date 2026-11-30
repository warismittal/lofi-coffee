import { Component, useEffect, useState, type ReactNode } from 'react'
import * as A from './state/actions'
import { useStore } from './state/store'
import { Focus, ReportPage, TasteMap } from './pages/more'
import { EarsPage, VibePage, VisionPage } from './pages/senses'
import { ArtistPage, Colophon, EpisodePage, Home, Library, Liked, PlaylistPage, Radio, Search } from './pages/story'
import { NowBrewing } from './ui/now'
import { ReaderPage } from './pages/reader'
import { PowerOn } from './ui/stage'
import { Contents, Masthead, MARK, Onboarding, PlayerDeck, Rail, Toasts } from './ui/shell'

class Guard extends Component<{ children: ReactNode; k: string }, { err: string | null }> {
  state = { err: null as string | null }
  static getDerivedStateFromError(e: Error) { return { err: e.message } }
  componentDidUpdate(p: { k: string }) { if (p.k !== this.props.k && this.state.err) this.setState({ err: null }) }
  render() {
    if (this.state.err) return <div className="spill"><h3 className="display">this cup spilled ☕</h3><p className="muted">{this.state.err}</p><button className="btn" onClick={() => this.setState({ err: null })}>pour again</button></div>
    return this.props.children
  }
}

/** The "senses" chapters keep their own layout; they get a band wrapper and a colophon. */
const Wrapped = ({ children }: { children: ReactNode }) => <div className="issue"><section className="band ink sense">{children}</section><Colophon /></div>

function Page({ route }: { route: string }) {
  if (route.startsWith('playlist-')) return <PlaylistPage id={route.slice(9)} />
  if (route.startsWith('artist-')) return <ArtistPage id={route.slice(7)} />
  switch (route) {
    case 'radio': return <Radio />
    case 'episode': return <EpisodePage />
    case 'search': return <Search />
    case 'library': return <Library />
    case 'read': return <ReaderPage />
    case 'liked': return <Liked />
    case 'vibe': return <Wrapped><VibePage /></Wrapped>
    case 'vision': return <Wrapped><VisionPage /></Wrapped>
    case 'ears': return <Wrapped><EarsPage /></Wrapped>
    case 'focus': return <Wrapped><Focus /></Wrapped>
    case 'map': return <Wrapped><TasteMap /></Wrapped>
    case 'report': return <Wrapped><ReportPage /></Wrapped>
    default: return <Home />
  }
}

export default function App() {
  const { ready, route, nowOpen, onboarding, panel, theme } = useStore((s) => ({ ready: s.ready, route: s.route, nowOpen: s.nowOpen, onboarding: s.showOnboarding, panel: s.panel, theme: s.theme }))
  useEffect(() => { void A.init() }, [])
  const [powered, setPowered] = useState(false)
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }) }, [route])
  const intro = !powered && <PowerOn onDone={() => setPowered(true)} />
  if (!ready) return <><div className="splash"><div><img src={MARK} alt="" /><p className="hand">warming up the tape deck…</p></div></div>{intro}</>
  return (
    <div className={'site' + (panel ? ' with-rail' : '')}>
      <Masthead />
      <main className="main" key={route + theme}>
        <Guard k={route}><Page route={route} /></Guard>
      </main>
      <Guard k="rail"><Rail /></Guard>
      <PlayerDeck key={theme} />
      {nowOpen && <Guard k="now"><NowBrewing key={theme} /></Guard>}
      <Contents />
      {onboarding && powered && <Onboarding />}
      <Toasts />
      {intro}
    </div>
  )
}
