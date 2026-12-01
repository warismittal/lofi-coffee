import { Component, useEffect, useState, type ReactNode } from 'react'
import * as A from './state/actions'
import { useStore } from './state/store'
import { Home, PodcastPage, Playlists, RadioPage, Songs } from './pages/main'
import { ReaderPage } from './pages/reader'
import { ArtistPage, EpisodePage, Liked, PlaylistPage } from './pages/story'
import { NowBrewing } from './ui/now'
import { Masthead, MARK, PlayerDeck, Rail, TabBar, Toasts } from './ui/shell'
import { PowerOn } from './ui/stage'

class Guard extends Component<{ children: ReactNode; k: string }, { err: string | null }> {
  state = { err: null as string | null }
  static getDerivedStateFromError(e: Error) { return { err: e.message } }
  componentDidUpdate(p: { k: string }) { if (p.k !== this.props.k && this.state.err) this.setState({ err: null }) }
  render() {
    if (this.state.err) return <div className="spill"><h3 className="display">something spilled ☕</h3><p className="muted">{this.state.err}</p><button className="btn" onClick={() => this.setState({ err: null })}>try again</button></div>
    return this.props.children
  }
}

function Page({ route }: { route: string }) {
  if (route.startsWith('playlist-')) return <PlaylistPage id={route.slice(9)} />
  if (route.startsWith('artist-')) return <ArtistPage id={route.slice(7)} />
  switch (route) {
    case 'songs': return <Songs />
    case 'playlists': return <Playlists />
    case 'liked': return <Liked />
    case 'radio': return <RadioPage />
    case 'podcast': return <PodcastPage />
    case 'episode': return <EpisodePage />
    case 'read': return <ReaderPage />
    default: return <Home />
  }
}

export default function App() {
  const { ready, route, nowOpen, panel } = useStore((s) => ({ ready: s.ready, route: s.route, nowOpen: s.nowOpen, panel: s.panel }))
  useEffect(() => { void A.init() }, [])
  const [powered, setPowered] = useState(false)
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }) }, [route])
  const intro = !powered && <PowerOn onDone={() => setPowered(true)} />
  if (!ready) return <><div className="splash"><img src={MARK} alt="" /></div>{intro}</>
  return (
    <div className={'site' + (panel ? ' with-rail' : '')}>
      <Masthead />
      <main className="main" key={route}>
        <Guard k={route}><Page route={route} /></Guard>
      </main>
      <Guard k="rail"><Rail /></Guard>
      <PlayerDeck />
      <TabBar />
      {nowOpen && <Guard k="now"><NowBrewing /></Guard>}
      <Toasts />
      {intro}
    </div>
  )
}
