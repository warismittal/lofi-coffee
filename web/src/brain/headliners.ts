// Real artists who shaped lofi — the "headliners" on the stage.
// Their recordings are copyrighted, so the site never streams them: every track links
// out to Spotify and YouTube, and "an episode inspired by…" writes a story in their
// spirit, scored with lofi coffee's own generated songs. Facts are checked against
// Music Finland, the Cornell Daily Sun, Hypebot, Time Out and EDM Sauce (see README).

export interface Headliner {
  id: string
  name: string
  from: string
  billing: string          // one line under the name on the playbill
  story: string[]          // a short programme note
  tracks: { title: string; note?: string }[]
  inspired: string         // the sentence handed to the story engine
  motif: 'moon' | 'donut' | 'radio' | 'rain' | 'bubble' | 'arcade' | 'eyes' | 'heart'
}

export const HEADLINERS: Headliner[] = [
  {
    id: 'nujabes', name: 'Nujabes', from: 'Tokyo, Japan', billing: 'the one who started it, with J Dilla',
    story: [
      'A Japanese producer credited, alongside J Dilla, with essentially inventing the sound this whole site runs on.',
      'His work on the anime Samurai Champloo — “aruarian dance” most of all — is where many people first heard lofi without knowing its name.',
    ],
    tracks: [{ title: 'Feather', note: 'feat. Cise Starr & Akin from CYNE' }, { title: 'aruarian dance', note: 'Samurai Champloo' }, { title: 'Luv(sic.) pt3', note: 'feat. Shing02' }, { title: 'Lady Brown', note: 'feat. Cise Starr & Akin' }],
    inspired: 'a quiet samurai walk through tokyo at night, warm jazzy piano and flute, mellow and nostalgic',
    motif: 'moon',
  },
  {
    id: 'dilla', name: 'J Dilla', from: 'Detroit, USA', billing: 'the drums everyone still borrows',
    story: [
      'The producer whose loose, behind-the-beat drums became the lofi swing.',
      'Donuts (2006) — short loops, chopped soul, made largely from a hospital bed — is the album every beatmaker studies.',
    ],
    tracks: [{ title: 'Two Can Win', note: 'Donuts' }, { title: 'Love', note: 'The Shining' }, { title: 'Runnin’', note: 'The Pharcyde, prod. Jay Dee' }],
    inspired: 'dusty soul records on a sunday afternoon, loose swinging drums, warm and a little bittersweet',
    motif: 'donut',
  },
  {
    id: 'lofigirl', name: 'Lofi Girl', from: 'France · YouTube', billing: 'the girl studying by the window',
    story: [
      'The channel formerly called ChilledCow, home of “lofi hip hop radio – beats to relax/study to”.',
      'It runs its own label, Lofi Records, pressing vinyl and signing artists — and its stream is how most of the world found the genre.',
    ],
    tracks: [{ title: 'lofi hip hop radio – beats to relax/study to', note: '24/7 stream' }],
    inspired: 'studying late at my desk by the window, rain outside, calm and focused, a cat asleep nearby',
    motif: 'radio',
  },
  {
    id: 'idealism', name: 'Idealism', from: 'Finland → Edinburgh', billing: 'Finland’s most-streamed artist on Spotify',
    story: [
      'Lassi Kotamäki, a Finnish producer based in Edinburgh — at one point the most-streamed Finnish artist on Spotify.',
      '“Controlla” alone passed thirty million streams; the Rainy Evening EP (2017) is exactly what it sounds like.',
    ],
    tracks: [{ title: 'Controlla' }, { title: 'Rainy Evening', note: 'EP, 2017' }],
    inspired: 'a rainy evening in a northern city, streetlights on wet stone, soft and dreamy',
    motif: 'rain',
  },
  {
    id: 'kupla', name: 'Kupla', from: 'Helsinki → London', billing: 'six records in three years',
    story: [
      'Lauri Achté, born and raised in Helsinki, now London-based — over two million monthly listeners.',
      'Between 2017 and 2019 he released six albums and EPs; Imaginary (2019) is the soft, floating one.',
    ],
    tracks: [{ title: 'Imaginary', note: 'album, 2019' }],
    inspired: 'floating on a lake at dawn in finland, misty and imaginary, soft bells and slow keys',
    motif: 'bubble',
  },
  {
    id: 'tomppabeats', name: 'Tomppabeats', from: 'Helsinki, Finland', billing: 'arcade lights and harbour air',
    story: [
      'A Helsinki producer and one of the three Finns behind almost four million monthly Spotify plays.',
      'Harbor (2016) and Arcade (2017) — short, crackly, nostalgic sketches.',
    ],
    tracks: [{ title: 'Harbor', note: 'album, 2016' }, { title: 'Arcade', note: 'album, 2017' }],
    inspired: 'an old arcade by the harbour at closing time, neon and nostalgia, crackly and playful',
    motif: 'arcade',
  },
  {
    id: 'potsu', name: 'potsu', from: 'lofi classic', billing: 'eyes closed, letting go',
    story: [
      'Behind two of the songs that keep showing up on “best lofi ever” lists.',
      'Gentle, guitar-led and a little sleepy — music for the bus home.',
    ],
    tracks: [{ title: 'im closing my eyes', note: 'feat. shiloh' }, { title: 'Letting Go' }],
    inspired: 'the bus home at sunset with my eyes closed, gentle guitar, letting go of the day',
    motif: 'eyes',
  },
  {
    id: 'jinsang', name: 'Jinsang', from: 'lofi classic', billing: 'soft keys, softer heart',
    story: [
      'A producer whose “affection.” became one of the genre’s timeless anthems.',
      'Warm keys and tender, unhurried drums.',
    ],
    tracks: [{ title: 'affection.' }],
    inspired: 'a slow morning with someone i love, warm keys, tender and unhurried',
    motif: 'heart',
  },
]

export const spotifyURL = (h: Headliner, track?: string) => `https://open.spotify.com/search/${encodeURIComponent(`${h.name} ${track || ''}`.trim())}`
export const youtubeURL = (h: Headliner, track?: string) => `https://www.youtube.com/results?search_query=${encodeURIComponent(`${h.name} ${track || ''}`.trim())}`
