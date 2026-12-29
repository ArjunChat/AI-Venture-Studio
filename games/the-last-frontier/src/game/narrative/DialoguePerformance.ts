import type { Expression, FacePose, FaceUnit } from '../characters/FaceController';
import type { ClipName } from '../characters/motion';

/** Mouth shapes shared by estimated and recorded speech. */
export type Viseme = 'rest' | 'aa' | 'ee' | 'oh' | 'oo' | 'mbp' | 'fv' | 'ss' | 'ln' | 'th';
export const VISEMES: Record<Viseme, FacePose> = {
  rest: { jawOpen: 0 }, aa: { jawOpen: 0.38, mouthLowerDown: 0.2 }, ee: { jawOpen: 0.16, mouthStretch: 0.26, mouthUpperUp: 0.12 }, oh: { jawOpen: 0.28, mouthFunnel: 0.38 }, oo: { jawOpen: 0.12, mouthPucker: 0.5 },
  mbp: { jawOpen: 0, mouthPress: 0.46 }, fv: { jawOpen: 0.07, mouthRollLower: 0.42, mouthUpperUp: 0.1 }, ss: { jawOpen: 0.07, mouthStretch: 0.18, mouthLowerDown: 0.12 }, ln: { jawOpen: 0.17, mouthLowerDown: 0.1 }, th: { jawOpen: 0.13, mouthUpperUp: 0.08 },
};
export interface VisemeKey { t: number; v: Viseme }
export interface EmotionKey { t: number; emotion: Expression; strength?: number }
/** A recorded line. Only `duration` is required; anything missing is estimated from the text. */
export interface VoiceTrack {
  /** Path under public/assets/voice. */ audio?: string;
  duration: number; visemes?: VisemeKey[]; emotions?: EmotionKey[];
  /** Blendshape curves on ARKit names (NVIDIA Audio2Face and similar tools export these). */ curves?: { fps: number; names: string[]; frames: number[][] };
}

const GROUP: [RegExp, Viseme][] = [[/[mbp]/, 'mbp'], [/[fv]/, 'fv'], [/[szcxj]/, 'ss'], [/[a]/, 'aa'], [/[eiy]/, 'ee'], [/[o]/, 'oh'], [/[uwq]/, 'oo'], [/[lndtr]/, 'ln'], [/[hgk]/, 'th']];
/** Estimates speech timing and mouth shapes from text, so faces move before any voice is recorded. */
export function estimateSpeech(text: string): { duration: number; visemes: VisemeKey[] } {
  const visemes: VisemeKey[] = []; let t = 0.12, last: Viseme = 'rest';
  const push = (v: Viseme) => { if (v !== last) { visemes.push({ t: +t.toFixed(3), v }); last = v; } };
  for (const ch of text.toLowerCase()) {
    if (/[.!?]/.test(ch)) { push('rest'); t += last === 'rest' && visemes.length === 0 ? 0 : 0.3; continue; }
    if (/[,;:]/.test(ch)) { push('rest'); t += 0.18; continue; }
    if (ch === ' ') { t += 0.045; continue; }
    const v = GROUP.find(([r]) => r.test(ch))?.[1]; if (!v) continue;
    push(v); t += /[aeiou]/.test(ch) ? 0.078 : 0.05;
  }
  push('rest'); return { duration: +t.toFixed(3), visemes };
}

/** ARKit coefficient names to the game's symmetrical face units. */
const ARKIT: Record<string, FaceUnit> = { mouthClose: 'mouthPress', mouthDimple: 'mouthStretch', mouthRollUpper: 'mouthPress', mouthShrugLower: 'mouthShrugUpper' };
const KNOWN = new Set<string>(['eyeBlink', 'eyeSquint', 'eyeWide', 'eyeLookUp', 'eyeLookDown', 'browDown', 'browOuterUp', 'browInnerUp', 'cheekSquint', 'cheekPuff', 'noseSneer', 'jawOpen', 'mouthSmile', 'mouthFrown', 'mouthPress', 'mouthStretch', 'mouthFunnel', 'mouthPucker', 'mouthUpperUp', 'mouthLowerDown', 'mouthRollLower', 'mouthShrugUpper']);
export function arkitPose(names: string[], values: number[]): FacePose {
  const out: Record<string, number> = { jawOpen: 0 };
  names.forEach((n, i) => { const base = n.replace(/_?(Left|Right|L|R)$/, ''), u = KNOWN.has(base) ? base : ARKIT[base]; if (u) out[u] = Math.max(out[u] ?? 0, values[i] ?? 0); });
  return out;
}

export interface Direction { emotion?: Expression; strength?: number; gesture?: ClipName; reaction?: Expression; reactionGesture?: ClipName }
/** Clip a speaker loops for an emotion, unless the line directs one. */
export const TALK_CLIP: Record<Expression, ClipName> = { neutral: 'talk', focused: 'talk2', concerned: 'talkNervous', angry: 'talkAngry', sad: 'talkSad', confident: 'talkRelaxed', surprised: 'talk2', determined: 'talkFirm' };
/** What a listener's face does by default when hearing an emotion. */
export const REACTION: Record<Expression, Expression> = { neutral: 'neutral', focused: 'focused', concerned: 'concerned', angry: 'concerned', sad: 'concerned', confident: 'neutral', surprised: 'concerned', determined: 'focused' };

export interface PerformanceEvents { onAudio?(path: string): void; onEmotion?(e: Expression, strength: number): void; onEnd?(): void }
/** Clock for one spoken line. Presentation reads `mouth`, `emotion` and `speaking`; audio, when recorded, starts through `onAudio`. */
export class DialoguePerformance {
  time = 0; readonly duration: number; emotion: Expression; strength: number; private vi = -1; private ei = 0; private ended = false; private readonly visemes: VisemeKey[]; private readonly emotions: EmotionKey[];
  constructor(readonly text: string, readonly direction: Direction = {}, private readonly voice: VoiceTrack | null = null, private readonly events: PerformanceEvents = {}) {
    const guess = estimateSpeech(text), k = voice ? voice.duration / guess.duration : 1; this.duration = voice?.duration ?? guess.duration;
    this.visemes = voice?.visemes ?? guess.visemes.map((x) => ({ ...x, t: x.t * k })); this.emotions = [...(voice?.emotions ?? [])].sort((a, b) => a.t - b.t); this.emotion = direction.emotion ?? 'neutral'; this.strength = direction.strength ?? 1;
    if (voice?.audio) events.onAudio?.(voice.audio);
  }
  get speaking() { return this.time < this.duration; }
  get mouth(): FacePose {
    if (!this.speaking) return {};
    const c = this.voice?.curves; if (c) return arkitPose(c.names, c.frames[Math.min(c.frames.length - 1, Math.floor(this.time * c.fps))] ?? []);
    return VISEMES[this.vi < 0 ? 'rest' : this.visemes[this.vi].v];
  }
  update(dt: number) {
    this.time += dt; while (this.vi + 1 < this.visemes.length && this.visemes[this.vi + 1].t <= this.time) this.vi++;
    while (this.ei < this.emotions.length && this.emotions[this.ei].t <= this.time) { const e = this.emotions[this.ei++]; this.emotion = e.emotion; this.strength = e.strength ?? 1; this.events.onEmotion?.(this.emotion, this.strength); }
    if (!this.ended && !this.speaking) { this.ended = true; this.events.onEnd?.(); }
  }
}
