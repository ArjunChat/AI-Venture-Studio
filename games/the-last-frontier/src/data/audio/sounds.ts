/** Every combat sound by name. Each is built from filtered noise and tones at run time. Give an entry a `sample` (a file under public/assets/audio) and the recording replaces the recipe, with the same gain, range and variation. */
export type Layer =
  | { kind: 'noise'; pass: 'lowpass' | 'highpass' | 'bandpass'; from: number; to?: number; q?: number; gain: number; time: number; at?: number }
  | { kind: 'tone'; wave: OscillatorType; from: number; to?: number; gain: number; time: number; at?: number };
export interface SoundDef { layers: Layer[]; sample?: string; gain: number; /** Pitch variation between plays. */ vary: number; /** Metres at which the sound has lost about half its strength. */ reach: number; /** Fast enough that its delay over distance is heard. */ far?: boolean }

const n = (pass: 'lowpass' | 'highpass' | 'bandpass', from: number, to: number, gain: number, time: number, at = 0, q = 0.7): Layer => ({ kind: 'noise', pass, from, to, gain, time, at, q });
const t = (from: number, to: number, gain: number, time: number, at = 0, wave: OscillatorType = 'sine'): Layer => ({ kind: 'tone', wave, from, to, gain, time, at });
const click = (f: number, gain: number, at = 0) => n('bandpass', f, f * 0.8, gain, 0.022, at, 2.4);

export const SOUNDS = {
  shot_rifle: { layers: [n('highpass', 2600, 1500, 0.55, 0.03), n('lowpass', 3400, 160, 1.25, 0.2), t(165, 46, 0.9, 0.13), n('lowpass', 700, 130, 0.34, 1.1, 0.05), n('bandpass', 480, 240, 0.1, 0.9, 0.42)], gain: 0.8, vary: 0.05, reach: 42, far: true },
  shot_marksman: { layers: [n('highpass', 2300, 1200, 0.65, 0.035), n('lowpass', 3000, 110, 1.5, 0.3), t(130, 36, 1.15, 0.2), n('lowpass', 620, 90, 0.5, 1.7, 0.06), n('bandpass', 420, 200, 0.16, 1.4, 0.5)], gain: 0.9, vary: 0.03, reach: 60, far: true },
  shot_sidearm: { layers: [n('highpass', 3000, 2000, 0.5, 0.022), n('lowpass', 4200, 260, 0.95, 0.12), t(210, 70, 0.6, 0.09), n('lowpass', 760, 200, 0.2, 0.7, 0.04)], gain: 0.7, vary: 0.05, reach: 28, far: true },
  dry: { layers: [click(3400, 0.5), click(1700, 0.3, 0.012)], gain: 0.5, vary: 0.04, reach: 4 },
  mag_out: { layers: [click(2100, 0.55), n('bandpass', 900, 1500, 0.3, 0.09, 0.02, 1.2)], gain: 0.55, vary: 0.05, reach: 5 },
  mag_in: { layers: [n('bandpass', 1300, 800, 0.3, 0.06, 0, 1.2), click(1500, 0.8, 0.05), t(190, 90, 0.25, 0.05, 0.05)], gain: 0.65, vary: 0.05, reach: 5 },
  action: { layers: [n('bandpass', 1700, 2500, 0.4, 0.07, 0, 1.6), click(1300, 0.85, 0.12), t(240, 110, 0.22, 0.05, 0.12)], gain: 0.65, vary: 0.04, reach: 6 },
  draw: { layers: [n('bandpass', 700, 1400, 0.28, 0.16, 0, 0.8), click(1900, 0.22, 0.14)], gain: 0.5, vary: 0.06, reach: 4 },
  holster: { layers: [n('bandpass', 1200, 600, 0.26, 0.15, 0, 0.8), click(1200, 0.16, 0.12)], gain: 0.5, vary: 0.06, reach: 4 },
  aim: { layers: [n('bandpass', 1000, 1500, 0.16, 0.08, 0, 0.9)], gain: 0.35, vary: 0.08, reach: 3 },
  blocked: { layers: [click(1100, 0.4)], gain: 0.4, vary: 0.04, reach: 3 },
  case_drop: { layers: [t(4200, 3900, 0.1, 0.07, 0, 'triangle'), t(5100, 4800, 0.06, 0.05, 0.09, 'triangle')], gain: 0.3, vary: 0.16, reach: 4 },
  hit_earth: { layers: [n('lowpass', 900, 160, 0.8, 0.12), n('bandpass', 2200, 1200, 0.2, 0.1, 0.03)], gain: 0.55, vary: 0.12, reach: 14 },
  hit_stone: { layers: [click(2900, 0.8), n('highpass', 2600, 1600, 0.4, 0.09), t(2300, 900, 0.07, 0.26, 0.02)], gain: 0.55, vary: 0.16, reach: 18 },
  hit_wood: { layers: [n('bandpass', 620, 300, 0.9, 0.08, 0, 1.5), t(250, 120, 0.3, 0.07)], gain: 0.55, vary: 0.12, reach: 15 },
  hit_metal: { layers: [click(3600, 0.6), t(1480, 1440, 0.22, 0.5, 0, 'triangle'), t(2890, 2840, 0.12, 0.32, 0, 'triangle')], gain: 0.5, vary: 0.12, reach: 20 },
  hit_cloth: { layers: [n('lowpass', 700, 200, 0.7, 0.07)], gain: 0.5, vary: 0.1, reach: 12 },
  plate: { layers: [t(1120, 1105, 0.45, 1.3, 0, 'triangle'), t(2680, 2650, 0.2, 0.8, 0, 'triangle'), click(2600, 0.7)], gain: 0.55, vary: 0.02, reach: 40, far: true },
  near_miss: { layers: [n('bandpass', 5200, 1500, 0.6, 0.085, 0, 2.2)], gain: 0.5, vary: 0.2, reach: 6 },
  hurt: { layers: [t(120, 46, 0.7, 0.18), n('lowpass', 520, 160, 0.6, 0.12)], gain: 0.7, vary: 0.06, reach: 5 },
  fall: { layers: [n('lowpass', 420, 110, 0.9, 0.24), n('bandpass', 1300, 700, 0.2, 0.3, 0.08)], gain: 0.6, vary: 0.08, reach: 14 },
  suspicious: { layers: [t(311, 294, 0.16, 0.5, 0, 'triangle')], gain: 0.5, vary: 0, reach: 99 },
  detected: { layers: [t(196, 185, 0.26, 0.9, 0, 'triangle'), t(277, 262, 0.18, 0.9, 0, 'triangle')], gain: 0.5, vary: 0, reach: 99 },
  radio: { layers: [n('bandpass', 1900, 1900, 0.35, 0.06, 0, 3), n('bandpass', 1500, 1500, 0.22, 0.05, 0.08, 3)], gain: 0.45, vary: 0.03, reach: 99 },
  order: { layers: [t(520, 660, 0.12, 0.09, 0, 'triangle')], gain: 0.5, vary: 0, reach: 99 },
  refused: { layers: [t(300, 220, 0.14, 0.14, 0, 'triangle')], gain: 0.5, vary: 0, reach: 99 },
  door_steel: { layers: [click(900, 0.5), n('bandpass', 420, 260, 0.3, 0.5, 0.05, 4), t(170, 120, 0.12, 0.45, 0.06, 'triangle'), n('lowpass', 300, 90, 0.5, 0.16, 0.6), click(700, 0.5, 0.62)], gain: 0.6, vary: 0.06, reach: 14 },
  door_wood: { layers: [click(1300, 0.35), n('bandpass', 760, 520, 0.2, 0.42, 0.05, 6), n('lowpass', 420, 140, 0.4, 0.1, 0.6)], gain: 0.55, vary: 0.08, reach: 12 },
  power_down: { layers: [t(98, 28, 0.6, 1.3, 0, 'sawtooth'), n('lowpass', 500, 90, 0.4, 0.9)], gain: 0.4, vary: 0, reach: 25 },
  bell: { layers: [click(2400, 0.35), t(742, 736, 0.4, 2.2, 0, 'triangle'), t(1186, 1178, 0.2, 1.6, 0, 'triangle'), t(2240, 2220, 0.08, 0.8, 0, 'triangle'), t(742, 736, 0.24, 1.8, 0.7, 'triangle')], gain: 0.5, vary: 0.02, reach: 60 },
  /** Far away and under the ground: nothing sharp is left of it. */ thud: { layers: [t(46, 24, 1.1, 1.6), n('lowpass', 150, 40, 0.9, 2.6), n('lowpass', 240, 60, 0.35, 4.5, 0.5)], gain: 0.8, vary: 0, reach: 99 },
  wheel: { layers: [n('bandpass', 380, 520, 0.35, 0.5, 0, 6), t(210, 250, 0.1, 0.5, 0, 'sawtooth'), n('bandpass', 420, 300, 0.35, 0.55, 0.7, 6), t(240, 190, 0.1, 0.5, 0.7, 'sawtooth'), n('lowpass', 260, 70, 0.8, 0.4, 1.5), click(600, 0.6, 1.52)], gain: 0.6, vary: 0.03, reach: 22 },
  gush: { layers: [t(52, 28, 0.9, 1.4), n('lowpass', 420, 160, 0.9, 3.8, 0.2), n('bandpass', 900, 500, 0.5, 4.2, 0.4, 0.6), n('highpass', 2400, 1700, 0.16, 3.6, 0.5)], gain: 0.75, vary: 0, reach: 70 },
  knock: { layers: [n('lowpass', 480, 160, 0.8, 0.07), click(520, 0.5), n('lowpass', 480, 160, 0.75, 0.07, 0.34), click(520, 0.45, 0.34), n('lowpass', 480, 160, 0.8, 0.07, 0.68), click(520, 0.5, 0.68)], gain: 0.6, vary: 0.03, reach: 25 },
  siren: { layers: [t(290, 640, 0.3, 2.6, 0, 'sawtooth'), t(640, 300, 0.3, 2.8, 2.6, 'sawtooth'), t(296, 652, 0.2, 2.6, 0.06, 'triangle'), t(652, 306, 0.2, 2.8, 2.66, 'triangle')], gain: 0.4, vary: 0, reach: 400, far: true },
  page: { layers: [n('bandpass', 2600, 3800, 0.18, 0.14, 0, 0.8), n('bandpass', 1900, 2600, 0.1, 0.1, 0.1, 0.8)], gain: 0.4, vary: 0.12, reach: 4 },
  key: { layers: [click(2900, 0.35), click(2300, 0.3, 0.11), click(2900, 0.35, 0.3), click(2300, 0.3, 0.52)], gain: 0.5, vary: 0.04, reach: 7 },
  cut: { layers: [click(3100, 0.5), n('bandpass', 1500, 900, 0.3, 0.08, 0.02, 1.4), click(1500, 0.5, 0.1)], gain: 0.5, vary: 0.08, reach: 6 },
} satisfies Record<string, SoundDef>;
export type SoundId = keyof typeof SOUNDS;
