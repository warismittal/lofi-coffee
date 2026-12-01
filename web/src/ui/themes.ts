// One palette for the whole site — Waris's plum leaf board:
//   #0C0420 night · #5D3C64 plum · #7B466A mauve · #9F6496 orchid · #D391B0 blush · #BA6E8F rose
// Cover art and cassette shells are drawn from it, so everything sits in one ombre.

export type Theme = 'plum'

export interface ThemeDef {
  id: Theme
  name: string
  art: string[]            // 5-colour ramp for procedural cover art: deep, deep2, mid, accent, light
  shell: string[]          // cassette / sleeve body colours
}

export const PLUM: ThemeDef = {
  id: 'plum',
  name: 'plum',
  art: ['#0C0420', '#5D3C64', '#7B466A', '#D391B0', '#F3E4EE'],
  shell: ['#7B466A', '#D391B0', '#5D3C64', '#9F6496', '#BA6E8F', '#E9CFDD'],
}
export const THEMES: ThemeDef[] = [PLUM]
export const themeDef = (_id?: string): ThemeDef => PLUM
export const currentTheme = (): ThemeDef => PLUM
