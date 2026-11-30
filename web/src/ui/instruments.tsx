// Line drawings of the band. Stroke = currentColor so they take the palette.
import type { ReactNode } from 'react'

const S = ({ children, label }: { children: ReactNode; label: string }) => (
  <svg className="inst-svg" viewBox="0 0 120 120" role="img" aria-label={label} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">{children}</svg>
)

export const INSTRUMENT_ART: Record<string, ReactNode> = {
  violin: (
    <S label="violin">
      <path d="M52 50c-9-2-12 6-8 12-6 4-7 16 2 22 8 6 20 5 26-2 5-6 4-15-2-19 4-6 0-14-8-13-3-4-7-4-10 0z" />
      <path d="M58 48 L70 14" /><path d="M70 14c4-3 8 0 6 4s-6 2-6-2" />
      <path d="M55 60c2 2 1 5-1 6M66 58c-2 2-1 5 1 6" />
      <path d="M57 56 L63 74" strokeWidth={1.4} /><path d="M60 55 L66 73" strokeWidth={1.4} />
      <path d="M22 96 L100 40" strokeWidth={2} /><path d="M20 99l6-3M98 38l4 5" />
    </S>
  ),
  guitar: (
    <S label="acoustic guitar">
      <path d="M44 70c-12 2-16 18-6 26 9 7 24 4 28-6 3-7 0-12-3-14 4-5 3-12-3-14-6-3-12 1-16 8z" />
      <circle cx={52} cy={80} r={5} />
      <path d="M58 72 L92 30" /><path d="M89 27l8-6 5 5-6 8z" />
      <path d="M93 25l3 3M97 22l3 3" strokeWidth={1.6} />
      <path d="M40 92l8-6" strokeWidth={1.6} />
    </S>
  ),
  rhodes: (
    <S label="rhodes electric piano">
      <rect x={14} y={42} width={92} height={22} rx={3} />
      {[24, 34, 44, 54, 64, 74, 84, 94].map((x) => <path key={x} d={`M${x} 52v12`} strokeWidth={1.6} />)}
      {[29, 39, 59, 69, 79].map((x) => <rect key={x} x={x - 2} y={52} width={4} height={6} fill="currentColor" stroke="none" />)}
      <path d="M14 46h92" /><path d="M26 64 L22 98M94 64 L98 98M24 82h72" />
    </S>
  ),
  piano: (
    <S label="upright piano">
      <path d="M22 30h76v62H22z" /><path d="M22 66h76" />
      {[31, 40, 49, 58, 67, 76, 85].map((x) => <path key={x} d={`M${x} 66v18`} strokeWidth={1.6} />)}
      {[35, 44, 62, 71, 80].map((x) => <rect key={x} x={x - 2} y={66} width={4} height={10} fill="currentColor" stroke="none" />)}
      <path d="M28 92v8M92 92v8M34 40h52" /><path d="M50 50h20" strokeWidth={1.6} />
    </S>
  ),
  pad: (
    <S label="synth pad">
      <rect x={18} y={56} width={84} height={34} rx={4} />
      {[30, 44, 58, 72, 86].map((x) => <circle key={x} cx={x} cy={68} r={3.4} />)}
      <path d="M26 82h68" strokeWidth={1.6} />
      <path d="M18 38c8-10 16-10 24 0s16 10 24 0 16-10 24 0 8 6 12 2" />
      <path d="M18 26c8-8 16-8 24 0s16 8 24 0 16-8 24 0" opacity={0.5} />
    </S>
  ),
  flute: (
    <S label="flute">
      <rect x={10} y={56} width={100} height={9} rx={4.5} />
      {[34, 44, 54, 68, 78, 88].map((x) => <circle key={x} cx={x} cy={60.5} r={2.2} fill="currentColor" stroke="none" />)}
      <path d="M22 56v9" strokeWidth={1.6} />
      <path d="M30 44c4-6 10-6 14 0M56 38c5-8 13-8 18 0M84 46c3-5 8-5 11 0" strokeWidth={1.6} opacity={0.7} />
    </S>
  ),
  bell: (
    <S label="glockenspiel bells">
      {[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x={20 + i * 14} y={30 + i * 5} width={9} height={60 - i * 10} rx={2} />)}
      <path d="M86 26l14-12M98 12l5 5" /><circle cx={84} cy={28} r={3} fill="currentColor" stroke="none" />
    </S>
  ),
  bass: (
    <S label="bass guitar">
      <path d="M30 76c-10 4-10 18 2 22 8 3 14-2 22-2s12 2 16-6c3-6-2-10-6-12 2-6-4-10-10-8-8 2-14 3-24 6z" />
      <path d="M56 78 L100 24" /><path d="M98 20l8-4 2 6-7 4z" />
      <path d="M44 84l10-6M48 90l10-6" strokeWidth={1.4} />
    </S>
  ),
  drums: (
    <S label="drum kit">
      <ellipse cx={60} cy={82} rx={22} ry={22} /><ellipse cx={60} cy={82} rx={8} ry={8} />
      <ellipse cx={28} cy={62} rx={13} ry={5} /><path d="M15 62v14c0 3 6 5 13 5s13-2 13-5V62" />
      <ellipse cx={94} cy={40} rx={16} ry={4} /><path d="M94 44v58" />
      <path d="M36 30l12 26M40 28l16 24" strokeWidth={1.8} />
    </S>
  ),
}

export const INSTRUMENT_NAMES: Record<string, string> = {
  violin: 'violin', guitar: 'nylon guitar', rhodes: 'rhodes', piano: 'upright piano', pad: 'synth pads',
  flute: 'flute', bell: 'glass bells', bass: 'bass', drums: 'brushed drums',
}
export const INSTRUMENT_LINES: Record<string, string> = {
  violin: 'bowed slow, vibrato blooming in after the first breath',
  guitar: 'nylon strings, plucked so softly you hear the fingertips',
  rhodes: 'warm electric keys with that wobbly tremolo shimmer',
  piano: 'an old upright, a little out of tune in the best way',
  pad: 'detuned saws, soft as fog on a window',
  flute: 'breathy, floating, a little off-the-grid',
  bell: 'tiny glass bars, like a music box remembering',
  bass: 'round and low, mostly felt, rarely noticed',
  drums: 'swung kick and snare, sidechained so the keys breathe',
}
