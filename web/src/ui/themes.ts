// The four palettes, sampled straight from the moodboards Waris picked.
// Each pairs a deep "ink" colour with an accent, plus a cream "paper" ground —
// the site alternates ink and paper chapters like a magazine.

export type Theme = 'velvet' | 'rue' | 'blueberry' | 'begonia'

export interface Swatch { hex: string; code: string; name: string }
export interface ThemeDef {
  id: Theme
  name: string
  mood: string
  chips: Swatch[]          // shown as Pantone chips (theme picker, colophon)
  art: string[]            // 5-colour ramp for procedural cover art: deep, deep2, mid, accent, cream
  shell: string[]          // cassette / sleeve body colours
}

export const THEMES: ThemeDef[] = [
  {
    id: 'velvet', name: 'velvet hour', mood: 'teal blue × magenta purple',
    chips: [
      { hex: '#07383F', code: '19-4524 TCX', name: 'Teal Blue' },
      { hex: '#58223C', code: '19-2428 TCX', name: 'Magenta Purple' },
    ],
    art: ['#07383F', '#3C1623', '#416E6F', '#A8507A', '#E6DCCB'],
    shell: ['#58223C', '#07383F', '#416E6F', '#3C1623', '#D9CDBE'],
  },
  {
    id: 'rue', name: 'rue madame', mood: 'classic blue × adobe',
    chips: [
      { hex: '#132F54', code: '19-4052 TCX', name: 'Classic Blue' },
      { hex: '#BD491A', code: '17-1340 TCX', name: 'Adobe' },
    ],
    art: ['#132F54', '#0B1C33', '#3B5578', '#D0622B', '#F1E7D8'],
    shell: ['#BD491A', '#132F54', '#E9DFD0', '#2A4A75', '#D98552'],
  },
  {
    id: 'blueberry', name: 'blueberry lemon', mood: 'pageant blue × blue frost × lemon',
    chips: [
      { hex: '#24344D', code: '19-4111 TCX', name: 'Pageant Blue' },
      { hex: '#A6C4E0', code: '14-4130 TCX', name: 'Blue Frost' },
      { hex: '#FAF2B1', code: '938 C', name: 'Lemon Glaze' },
    ],
    art: ['#24344D', '#162236', '#6F8DB0', '#F3E58E', '#F7F2DC'],
    shell: ['#FAF2B1', '#24344D', '#A6C4E0', '#F4EFD9', '#3D5375'],
  },
  {
    id: 'begonia', name: 'begonia', mood: 'navy blazer × begonia pink',
    chips: [
      { hex: '#102135', code: '19-4023 TCX', name: 'Navy Blazer' },
      { hex: '#CF768C', code: '15-2216 TCX', name: 'Begonia Pink' },
    ],
    art: ['#102135', '#323E54', '#CE778A', '#DDA4AD', '#F2DFDF'],
    shell: ['#CF768C', '#102135', '#E8C6C7', '#323E54', '#DDA4AD'],
  },
]

export const themeDef = (id: string): ThemeDef => THEMES.find((t) => t.id === id) || THEMES[0]
export const currentTheme = (): ThemeDef => themeDef(typeof document !== 'undefined' ? document.documentElement.dataset.lc || 'velvet' : 'velvet')
export const LEGACY: Record<string, Theme> = { espresso: 'velvet', sakura: 'begonia', santorini: 'rue' }
