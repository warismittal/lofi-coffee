import catalogJson from '../../../shared/catalog.json'
import lexiconJson from '../../../shared/lexicon.json'
import coffeeJson from '../../../shared/coffee.json'
import type { Order, Track } from './types'

export const CATALOG: Track[] = (catalogJson as unknown as { tracks: Track[] }).tracks
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const LEXICON: any = lexiconJson
export const ORDERS: Order[] = (coffeeJson as unknown as { orders: Order[] }).orders
import storiesJson from '../../../shared/stories.json'
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const STORIES: any = storiesJson
