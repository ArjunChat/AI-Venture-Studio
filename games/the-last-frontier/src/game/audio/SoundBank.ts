import { SOUNDS, type SoundDef, type SoundId } from '../../data/audio/sounds';

export interface Listener { x: number; y: number; z: number; yaw: number }
/** Sounds playing at once. Beyond this, quieter news is dropped instead of queued. */ const VOICES = 26, SPEED = 343;

/** Plays named sounds at places in the world. Callers never know whether a sound is synthesised or recorded. */
export class SoundBank {
  private ctx: AudioContext | null = null; private out!: AudioNode; private white!: AudioBuffer; private live = 0; private readonly samples = new Map<SoundId, AudioBuffer>(); readonly listener: Listener = { x: 0, y: 0, z: 0, yaw: 0 };
  /** Counts of what was asked for, so tests can check cues without hearing them. */ readonly played = new Map<SoundId, number>();

  attach(ctx: AudioContext, out: AudioNode) {
    this.ctx = ctx; this.out = out; this.white = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = this.white.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    for (const [id, s] of Object.entries(SOUNDS) as [SoundId, SoundDef][]) if (s.sample) void this.fetch(id, s.sample);
  }
  private async fetch(id: SoundId, file: string) { try { const r = await fetch(`${import.meta.env.BASE_URL}assets/audio/${file}`); if (r.ok) this.samples.set(id, await this.ctx!.decodeAudioData(await r.arrayBuffer())); } catch { /* the recipe keeps playing */ } }

  play(id: SoundId, at: { x: number; y: number; z: number } | null = null, power = 1) {
    this.played.set(id, (this.played.get(id) ?? 0) + 1); const c = this.ctx; if (!c || c.state !== 'running' || this.live >= VOICES) return; const s: SoundDef = SOUNDS[id], L = this.listener;
    let gain = s.gain * power, pan = 0, dull = 20000, wait = 0;
    if (at) { const dx = at.x - L.x, dz = at.z - L.z, d = Math.hypot(dx, at.y - L.y, dz); gain /= 1 + (d / s.reach) ** 1.6; if (gain < 0.004) return; pan = d < 0.6 ? 0 : ((dx * Math.cos(L.yaw) - dz * Math.sin(L.yaw)) / d) * 0.75 * Math.min(1, d / 4); dull = Math.max(420, 20000 / (1 + (d / (s.reach * 0.9)) ** 1.8 * 6)); if (s.far) wait = Math.min(1.2, d / SPEED); }
    const head = c.createGain(), filter = c.createBiquadFilter(), side = c.createStereoPanner(), t0 = c.currentTime + wait, k = 1 + (Math.random() * 2 - 1) * s.vary; head.gain.value = gain; filter.type = 'lowpass'; filter.frequency.value = dull; side.pan.value = pan; head.connect(filter); filter.connect(side); side.connect(this.out);
    let end = 0; const sample = this.samples.get(id);
    if (sample) { const n = c.createBufferSource(); n.buffer = sample; n.playbackRate.value = k; n.connect(head); n.start(t0); end = sample.duration / k; }
    else for (const l of s.layers) {
      const a = t0 + (l.at ?? 0), g = c.createGain(); g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(l.gain, a + 0.0015); g.gain.exponentialRampToValueAtTime(0.0008, a + l.time); g.connect(head); end = Math.max(end, (l.at ?? 0) + l.time);
      if (l.kind === 'tone') { const o = c.createOscillator(); o.type = l.wave; o.frequency.setValueAtTime(l.from * k, a); o.frequency.exponentialRampToValueAtTime((l.to ?? l.from) * k, a + l.time); o.connect(g); o.start(a); o.stop(a + l.time + 0.02); }
      else { const n = c.createBufferSource(), f = c.createBiquadFilter(); n.buffer = this.white; f.type = l.pass; f.Q.value = l.q ?? 0.7; f.frequency.setValueAtTime(l.from * k, a); f.frequency.exponentialRampToValueAtTime((l.to ?? l.from) * k, a + l.time); n.connect(f); f.connect(g); n.start(a, Math.random() * 0.8, l.time + 0.05); }
    }
    this.live++; setTimeout(() => { this.live--; side.disconnect(); }, (wait + end + 0.1) * 1000);
  }
  get voices() { return this.live; }
}
export const sounds = new SoundBank();
