// The reader: turns any document into a performance script.
//   1. split into paragraphs → lines (sentences, with quoted dialogue kept whole)
//   2. work out who is speaking each line — narrator, or a character found from
//      attribution ("…," Maya whispered), script format ("MAYA: …"), the name in the
//      sentence before, or turn-taking when nobody is named
//   3. read the emotion of every line — punctuation, attribution verbs, an emotion
//      lexicon and the NLP vibe model's mood — and turn it into prosody
//      (rate, pitch, volume, pause) for the speech engine
// Mirrored in api/engine/reader.py.
import { parseVibe } from './nlp'
import type { VibeResult } from './types'

export type Emotion = 'neutral' | 'joy' | 'sad' | 'excited' | 'angry' | 'fear' | 'whisper' | 'shout' | 'question' | 'hesitant' | 'tender'
export interface Prosody { rate: number; pitch: number; volume: number }
export interface Line {
  i: number; para: number; text: string; speaker: string; kind: 'narration' | 'dialogue'
  emotion: Emotion; intensity: number; prosody: Prosody; pause: number
}
export interface CastMember { id: string; name: string; lines: number; words: number; color: number }
export interface Script {
  title: string; lines: Line[]; cast: CastMember[]; paragraphs: number; words: number
  minutes: number; mood: VibeResult; emotions: Record<string, number>
}

export const EMOTION_FACE: Record<Emotion, string> = {
  neutral: '·', joy: '😊', sad: '😢', excited: '✨', angry: '😠', fear: '😨', whisper: '🤫', shout: '📣', question: '❓', hesitant: '…', tender: '🤍',
}
export const EMOTION_LABEL: Record<Emotion, string> = {
  neutral: 'neutral', joy: 'happy', sad: 'sad', excited: 'excited', angry: 'angry', fear: 'tense', whisper: 'whispered', shout: 'shouted', question: 'asking', hesitant: 'hesitant', tender: 'tender',
}
/** How each emotion bends the voice, at full expressiveness. */
export const PROSODY: Record<Emotion, Prosody> = {
  neutral: { rate: 1, pitch: 1, volume: 1 },
  joy: { rate: 1.06, pitch: 1.15, volume: 1 },
  sad: { rate: 0.84, pitch: 0.85, volume: 0.8 },
  excited: { rate: 1.14, pitch: 1.13, volume: 1 },
  angry: { rate: 1.08, pitch: 0.88, volume: 1 },
  fear: { rate: 1.12, pitch: 1.08, volume: 0.88 },
  whisper: { rate: 0.86, pitch: 1.02, volume: 0.4 },
  shout: { rate: 1.06, pitch: 1.18, volume: 1 },
  question: { rate: 0.98, pitch: 1.1, volume: 1 },
  hesitant: { rate: 0.84, pitch: 0.96, volume: 0.9 },
  tender: { rate: 0.9, pitch: 1.04, volume: 0.85 },
}

const SAY = 'said|says|asked|asks|replied|replies|answered|whispered|whispers|murmured|muttered|mumbled|breathed|shouted|shouts|yelled|yells|screamed|cried|called|snapped|growled|hissed|laughed|laughs|giggled|sighed|sighs|sobbed|exclaimed|added|continued|began|insisted|pleaded|begged|admitted|joked|teased|warned|whimpered|stammered|stuttered|groaned|grumbled|roared|announced|declared|repeated|agreed|interrupted|demanded|wondered|gasped|smiled|grinned'
const ROLE = '(?:[Hh]er|[Hh]is|[Tt]heir|[Tt]he|[Mm]y|[Oo]ur|[Yy]our)\\s+(?:old\\s+|young\\s+|little\\s+)?(?:grandfather|grandmother|grandpa|grandma|mother|father|mom|mum|dad|brother|sister|uncle|aunt|friend|teacher|boy|girl|man|woman|stranger|captain|doctor|driver|waiter|barista|boss|neighbour|neighbor|child|baby|kid|guard|soldier|king|queen|prince|princess|wizard|witch|robot|voice|professor|nurse|officer|host|guest)'
const WHO = `${ROLE}|[A-Z][\\w'’-]+|[Hh]e|[Ss]he|[Tt]hey|I|[Ww]e`
const ATTR_AFTER = new RegExp(`^[\\s,]*(?:(${SAY})\\s+(${WHO})|(${WHO})\\s+(${SAY}))\\b`) // case matters: names are capitalised
const ATTR_BEFORE = new RegExp(`(?:(${WHO})\\s+(${SAY})|(${SAY})\\s+(${ROLE}|[A-Z][\\w'’-]+))[^.!?"“”]{0,30}[,:]?\\s*$`)
const ROLE_RE = new RegExp(`\\b${ROLE}\\b`, 'gi')
/** "her grandfather" → "Grandfather" */
const roleName = (r: string) => { const w = r.trim().split(/\s+/).pop()!.toLowerCase(); return w.charAt(0).toUpperCase() + w.slice(1) }
const SCRIPT_LINE = /^([A-Z][A-Za-z .'’-]{0,24}|[A-Z0-9 ]{2,24})\s*:\s+(.+)$/

const STOP = new Set(('the a an and but or then suddenly for oh it its it\'s i i\'m im you you\'re he she they we did are right don\'t come maybe somewhere while when what why how yes no okay ok hey well so if in on at as after before this that there here his her their my our your mr mrs ms dr '
  + 'not now just still even only once again later soon today tonight tomorrow yesterday morning evening night chapter part one two three every each all some no nobody someone everyone everything nothing something '
  + 'god lord sir madam mom mum dad mother father please thanks thank sorry hello hi goodbye bye good great wait look listen stop go let let\'s with from into out up down over under about around through across '
  + 'monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december english hindi india london paris tokyo delhi mumbai').split(/\s+/))

const LEX: Partial<Record<Emotion, string[]>> = {
  joy: ['laugh', 'laughed', 'laughing', 'smile', 'smiled', 'grin', 'grinned', 'happy', 'happily', 'joy', 'delight', 'delighted', 'wonderful', 'beautiful', 'love', 'loved', 'lovely', 'glad', 'yay', 'hooray', 'thank', 'thanks', 'lucky', 'perfect', 'amazing', 'excellent', 'brilliant', 'cheerful', 'giggled', 'relief', 'relieved', 'fun', 'celebrate', 'warm'],
  sad: ['sad', 'sadly', 'tears', 'tear', 'cried', 'cry', 'crying', 'sobbed', 'sob', 'alone', 'lonely', 'lost', 'miss', 'missed', 'sorry', 'grief', 'died', 'dead', 'death', 'empty', 'goodbye', 'farewell', 'faded', 'fade', 'broken', 'hurt', 'pain', 'regret', 'sigh', 'sighed', 'gone', 'never', 'rejected', 'failed', 'fail', 'heavy', 'grey', 'gray', 'cold'],
  angry: ['angry', 'anger', 'furious', 'rage', 'hate', 'hated', 'damn', 'slammed', 'snapped', 'growled', 'shut', 'idiot', 'stupid', 'enough', 'how dare', 'fault', 'liar', 'unfair', 'glared', 'clenched'],
  fear: ['afraid', 'scared', 'fear', 'terrified', 'trembling', 'trembled', 'shaking', 'dark', 'darkness', 'suddenly', 'danger', 'dangerous', 'run', 'hide', 'quiet', 'shadow', 'shadows', 'pounding', 'nervous', 'panic', 'flickered', 'creaked', 'scream', 'screamed', 'help'],
  excited: ['wow', 'amazing', 'incredible', 'finally', 'yes', 'come on', 'hurry', 'quick', 'right now', 'ran', 'race', 'rushed', 'can\'t wait', 'look', 'roaring'],
  tender: ['gently', 'softly', 'tenderly', 'darling', 'dear', 'sweetheart', 'hug', 'hugged', 'held', 'hand', 'kiss', 'kissed', 'promise', 'always', 'together', 'home'],
}
const VERB_EMO: [RegExp, Emotion][] = [
  [/whisper|murmur|breathed|under (?:his|her|their) breath|mumbl/i, 'whisper'],
  [/shout|yell|scream|roar|bellow|cried out/i, 'shout'],
  [/laugh|giggl|grinn|smil|chuckl|beam/i, 'joy'],
  [/sigh|sob|whimper|wept|cried\b|choked/i, 'sad'],
  [/snap|growl|hiss|spat|snarl|glared/i, 'angry'],
  [/gasp|stammer|stutter|trembl/i, 'fear'],
  [/asked|wonder|enquir|inquir/i, 'question'],
  [/softly|gently|tender/i, 'tender'],
  [/quietly/i, 'tender'],
  [/nervous|anxious|fearful|shakily|uneasily/i, 'fear'],
  [/sadly|sorrowful|miserabl|bitterly/i, 'sad'],
  [/angrily|furious|coldly|sharply|groan|grumbl/i, 'angry'],
  [/happily|cheerful|brightly|warmly/i, 'joy'],
  [/excitedly|eagerly/i, 'excited'],
]

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))
const words = (s: string) => s.split(/\s+/).filter(Boolean).length

/** Clean whatever the extractor gives us: markdown, odd whitespace, smart quotes. */
export function normalize(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|\*|_|`)(\S[\s\S]*?\S|\S)\1/g, '$2')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Paragraph → chunks of narration and quoted dialogue, in order. */
function chunks(p: string): { text: string; quoted: boolean }[] {
  const out: { text: string; quoted: boolean }[] = []
  const re = /“([^”]+)”|"([^"]+)"/g
  let last = 0, m: RegExpExecArray | null
  while ((m = re.exec(p))) {
    if (m.index > last) out.push({ text: p.slice(last, m.index), quoted: false })
    out.push({ text: (m[1] ?? m[2]).trim(), quoted: true })
    last = m.index + m[0].length
  }
  if (last < p.length) out.push({ text: p.slice(last), quoted: false })
  // a short quoted phrase with no end punctuation in the middle of a sentence is a title or a term
  // (“The Cognitive Revolution”), not someone speaking — keep it in the narration
  const merged: { text: string; quoted: boolean }[] = []
  for (const c of out.filter((x) => x.text.trim())) {
    const prev = merged[merged.length - 1]
    const titleLike = c.quoted && prev && !prev.quoted && words(c.text) <= 6 && !/[.!?,;:…—-]$/.test(c.text.trim()) && !/[:,]\s*$/.test(prev.text) && !ATTR_BEFORE.test(prev.text)
    if (titleLike) prev.text += `“${c.text}”`
    else if (prev && !prev.quoted && !c.quoted) prev.text += c.text
    else merged.push({ ...c })
  }
  return merged
}

/** Sentences, keeping ellipses and initials together; very long sentences are split at commas. */
export function sentences(text: string): string[] {
  const s = text.replace(/\s+/g, ' ').trim()
  if (!s) return []
  const parts = s.match(/[^.!?…]+(?:[.!?…]+["'”’)]*|$)/g) || [s]
  const out: string[] = []
  for (let x of parts.map((p) => p.trim()).filter(Boolean)) {
    while (x.length > 240) { // speech engines stall on very long utterances
      const cut = x.lastIndexOf(',', 220) > 80 ? x.lastIndexOf(',', 220) + 1 : x.lastIndexOf(' ', 220)
      out.push(x.slice(0, cut).trim()); x = x.slice(cut).trim()
    }
    const prev = out[out.length - 1]
    if (out.length && (/^[\W_]+$/.test(x) || (/(\.\.\.|…)$/.test(prev) && /^[a-z]/.test(x)))) out[out.length - 1] += ' ' + x
    else out.push(x)
  }
  return out
}

/** Capitalised words that behave like names. */
function namesIn(text: string, known: Set<string>): string[] {
  const out: string[] = []
  for (const m of text.match(ROLE_RE) || []) out.push(roleName(m))
  const toks = text.match(/[A-Za-z][\w'’-]*|[.!?]/g) || []
  let start = true
  for (let k = 0; k < toks.length; k++) {
    const w = toks[k]
    if (/^[.!?]$/.test(w)) { start = true; continue }
    const base = w.replace(/['’]s$/, '')
    const cap = /^[A-Z][a-z]/.test(base) && !STOP.has(base.toLowerCase())
    if (cap) {
      const next = toks[k + 1] || ''
      const verbish = /(ed|s)$/.test(next) || new RegExp(`^(${SAY})$`, 'i').test(next) || /['’]s$/.test(w)
      if (!start || known.has(base) || verbish) out.push(base)
    }
    start = false
  }
  return out
}

function detectEmotion(text: string, kind: 'narration' | 'dialogue', attrVerb: string, mood: VibeResult | null): [Emotion, number] {
  const score: Partial<Record<Emotion, number>> = {}
  const add = (e: Emotion, v: number) => { score[e] = (score[e] || 0) + v }
  const t = text.trim(), low = ` ${t.toLowerCase()} `
  // punctuation & typography
  const caps = (t.match(/\b[A-Z]{2,}\b/g) || []).filter((w) => w !== 'I' && w.length > 1).length
  if (/!{2,}/.test(t) || caps >= 2 || (caps >= 1 && /!/.test(t))) add('shout', 1.6)
  if (/!\s*["”’]?$/.test(t)) add('excited', 1.1)
  if (/\?\s*["”’]?$/.test(t)) add('question', 1.15)
  if (/…|\.\.\.|—\s*$|(?:\b\w+\b—){1}/.test(t)) add('hesitant', 0.7)
  if (/^\(.*\)$/.test(t)) add('whisper', 1.4)
  // the attribution verb ("she whispered") is the strongest single cue
  const carried = attrVerb.startsWith('~') // a cue carried from the start of the quote counts a little less
  for (const [re, e] of VERB_EMO) if (re.test(attrVerb)) add(e, carried ? 1.5 : 2.2)
  // emotion words
  for (const [e, list] of Object.entries(LEX) as [Emotion, string[]][]) {
    for (const w of list) if (low.includes(` ${w} `) || low.includes(` ${w},`) || low.includes(` ${w}.`) || low.includes(` ${w}!`) || low.includes(` ${w}?`)) add(e, kind === 'dialogue' ? 0.8 : 0.55)
  }
  // the language model's read of the mood
  if (mood) {
    const v = mood.target.valence, en = mood.target.energy, conf = mood.confidence
    if (conf > 0.15) {
      if (v < 0.36) add('sad', 0.9 * conf)
      if (v > 0.66) add('joy', 0.8 * conf)
      if (en > 0.68) add('excited', 0.7 * conf)
      if (en < 0.3 && v >= 0.45) add('tender', 0.5 * conf)
    }
  }
  let best: Emotion = 'neutral', bestV = 0.75
  for (const [e, v] of Object.entries(score) as [Emotion, number][]) if (v > bestV) { best = e; bestV = v }
  // a whispered question is still a whisper; a shouted one is still a shout
  return [best, clamp((bestV - 0.5) / 2, 0.25, 1)]
}

export function prosodyFor(e: Emotion, intensity: number, expressiveness = 1): Prosody {
  const p = PROSODY[e], k = intensity * expressiveness
  const bend = (x: number) => 1 + (x - 1) * k
  return { rate: +bend(p.rate).toFixed(3), pitch: +bend(p.pitch).toFixed(3), volume: +clamp(bend(p.volume), 0.2, 1).toFixed(3) }
}

/** The whole pipeline: raw text → a cast and a line-by-line performance. */
export function buildScript(raw: string, title = 'untitled'): Script {
  const text = normalize(raw)
  const paras = text.split(/\n\s*\n|\n(?=[A-Z][A-Za-z .'’-]{0,24}:\s)/).map((p) => p.replace(/\n/g, ' ').trim()).filter(Boolean)
  const mood = parseVibe(text.slice(0, 4000))
  const known = new Set<string>()
  const cast = new Map<string, CastMember>()
  const member = (name: string): string => {
    const id = name === 'narrator' ? 'narrator' : name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    if (!cast.has(id)) cast.set(id, { id, name, lines: 0, words: 0, color: cast.size })
    if (id !== 'narrator') known.add(name)
    return id
  }
  member('narrator')
  const lines: Line[] = []
  let lastSpeaker: string | null = null, prevSpeaker: string | null = null, lastNamed: string | null = null
  const resolve = (who: string | undefined): string | null => {
    if (!who) return null
    if (/^(he|she|they|i|we)$/i.test(who)) {
      // a pronoun: the other person in the conversation, else the last person named
      const others = [...cast.keys()].filter((k) => k !== 'narrator' && k !== lastSpeaker)
      if (lastSpeaker && prevSpeaker && prevSpeaker !== lastSpeaker && cast.has(prevSpeaker)) return prevSpeaker
      if (lastNamed && lastNamed !== lastSpeaker) return member(lastNamed)
      return others[0] || (lastNamed ? member(lastNamed) : null)
    }
    if (new RegExp(`^${ROLE}$`, 'i').test(who)) return member(roleName(who))
    return STOP.has(who.toLowerCase()) ? null : member(who.charAt(0).toUpperCase() + who.slice(1).replace(/['’]s$/, ''))
  }
  const push = (text: string, speaker: string, kind: Line['kind'], para: number, verb: string, endOfPara: boolean) => {
    for (const [n, s] of sentences(text).entries()) {
      const [emotion, intensity] = detectEmotion(s, kind, n === 0 ? verb : verb ? `~${verb}` : '', words(s) > 3 ? parseVibe(s) : null)
      const c = cast.get(speaker)!
      c.lines++; c.words += words(s)
      lines.push({ i: lines.length, para, text: s, speaker, kind, emotion, intensity, prosody: prosodyFor(emotion, intensity), pause: 260 })
    }
    if (lines.length) {
      const l = lines[lines.length - 1]
      l.pause = endOfPara ? 700 : kind === 'dialogue' ? 380 : 300
      if (l.emotion === 'hesitant' || l.emotion === 'sad') l.pause += 250
    }
  }
  paras.forEach((p, pi) => {
    // screenplay / podcast-script format: "NAME: line"
    const sm = p.match(SCRIPT_LINE)
    if (sm && !/^(note|chapter|part|scene|act|title|http|https)$/i.test(sm[1].trim())) {
      const raw = sm[1].trim()
      const name = raw === raw.toUpperCase() ? raw.charAt(0) + raw.slice(1).toLowerCase() : raw
      const id = member(name)
      prevSpeaker = lastSpeaker; lastSpeaker = id
      push(sm[2], id, 'dialogue', pi, '', true)
      return
    }
    const cs = chunks(p)
    let paraVerb = ''
    cs.forEach((c, ci) => {
      if (!c.quoted) {
        for (const nm of namesIn(c.text, known)) lastNamed = nm
        // attribution fragments like ", Maya whispered." are folded into the quote, not read twice
        const prevQ = cs[ci - 1]?.quoted
        const am = prevQ ? c.text.match(ATTR_AFTER) : null
        let rest = c.text
        if (am) {
          // ", Maya laughed." is folded into the quote; ", Maya laughed, dropping onto the bench." is read in full
          const first = c.text.replace(/^[\s,]+/, '').match(/^[^.!?]*[.!?]?/)?.[0] || ''
          const tailWords = words(first) - words(am[0])
          rest = tailWords > 2 ? c.text.replace(/^[\s,]+/, '').replace(/^./, (x) => x.toUpperCase()) : c.text.replace(/^[\s,]+/, '').slice(first.length)
        }
        if (rest.trim().replace(/^[\s,.;:—-]+/, '')) push(rest.replace(/^[\s,.;:—-]+/, ''), 'narrator', 'narration', pi, '', ci === cs.length - 1)
        return
      }
      // who said it?
      const after = cs[ci + 1] && !cs[ci + 1].quoted ? cs[ci + 1].text.match(ATTR_AFTER) : null
      const before = cs[ci - 1] && !cs[ci - 1].quoted ? cs[ci - 1].text.match(ATTR_BEFORE) : null
      let speaker: string | null = null, verb = ''
      if (after) { speaker = resolve(after[2] || after[3]); verb = cs[ci + 1].text.slice(0, after[0].length + 28) }
      else if (before) { speaker = resolve(before[1] || before[4]); verb = before[0] }
      else if (ci >= 2 && cs[ci - 2].quoted && paraVerb && lastSpeaker) verb = paraVerb // "It's fine," he sighed. "Maybe next year."
      paraVerb = verb || paraVerb
      if (!speaker && cs[ci - 1] && !cs[ci - 1].quoted) {
        const ns = namesIn(cs[ci - 1].text, known)
        if (ns.length) speaker = member(ns[ns.length - 1])
      }
      if (!speaker && ci > 0 && cs.slice(0, ci).some((x) => x.quoted) && lastSpeaker) speaker = lastSpeaker // same paragraph, same speaker
      if (!speaker) {
        // nobody named: conversations take turns
        if (prevSpeaker && prevSpeaker !== lastSpeaker && cast.has(prevSpeaker)) speaker = prevSpeaker
        else speaker = lastNamed && member(lastNamed) !== lastSpeaker ? member(lastNamed) : member(lastSpeaker ? 'someone else' : 'someone')
      }
      if (speaker !== lastSpeaker) { prevSpeaker = lastSpeaker; lastSpeaker = speaker }
      push(c.text, speaker, 'dialogue', pi, verb, ci === cs.length - 1 || !!(after && ci + 1 === cs.length - 1 && after[0].length + 2 >= cs[ci + 1].text.trim().length))
    })
  })
  const totalWords = lines.reduce((a, l) => a + words(l.text), 0)
  const emotions: Record<string, number> = {}
  for (const l of lines) emotions[l.emotion] = (emotions[l.emotion] || 0) + 1
  const members = [...cast.values()].filter((c) => c.lines > 0 || c.id === 'narrator')
  return {
    title, lines, cast: members, paragraphs: paras.length, words: totalWords,
    minutes: totalWords / 150 + lines.reduce((a, l) => a + l.pause, 0) / 60000, mood, emotions,
  }
}

export const SAMPLE_TITLE = 'the last train'
export const SAMPLE_STORY = `The platform was almost empty when Maya arrived, out of breath, her umbrella dripping on the tiles.

"Did I miss it?" she asked.

Arjun looked up from his book and smiled. "You're lucky. It's running late, as always."

"Oh, thank god!" Maya laughed, dropping onto the bench beside him. "I ran the whole way here!"

For a while neither of them said anything. The rain drummed softly on the roof, and somewhere a radio was playing an old song.

"I got the letter today," Arjun said quietly. "They said no."

Maya's smile faded. "I'm so sorry. You worked so hard for that."

"It's fine," he sighed. "It's... fine. Maybe next year."

Then the lights flickered, and the whole station went dark.

"Arjun?" Maya whispered. "Are you still there?"

"Right here," he whispered back. "Don't move."

Suddenly a horn screamed through the dark, and two white lights came roaring out of the tunnel.

"THE TRAIN!" Maya shouted. "Come on, we have to go — now!"

They ran for the doors, laughing like children, and the train carried them home through the rain.`
