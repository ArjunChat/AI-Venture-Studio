import type { Settings } from '../../store/settingsStore';
import { sounds } from './SoundBank';

type Bus = 'ambience' | 'effects' | 'music';
export type Surface = 'earth' | 'gravel' | 'wood' | 'concrete' | 'water' | 'snow';

/** All sound is synthesised at run time with Web Audio, so nothing here is sampled or licensed from elsewhere. */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private master!: GainNode; private buses!: Record<Bus, GainNode>;
  private noise!: AudioBuffer; private windGain!: GainNode; private windTone!: BiquadFilterNode; private whistle!: GainNode;
  private hum!: GainNode; private statics!: GainNode; private fire!: GainNode; private water!: GainNode; private rain!: GainNode; private rainTone!: BiquadFilterNode;
  private chordTimer = 0; private chord = 0; private birdTimer = 6; private levels: Pick<Settings, 'master' | Bus> = { master: 0.8, ambience: 0.8, effects: 0.8, music: 0.55 };

  /** Browsers only allow audio after a user gesture; call this from one. */
  unlock() {
    if (this.ctx) { void this.ctx.resume(); return; }
    try { this.ctx = new AudioContext(); } catch { return; }
    const c = this.ctx, gain = (v: number, to: AudioNode) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    const comp = c.createDynamicsCompressor(); comp.connect(c.destination); this.master = gain(0, comp);
    this.buses = { ambience: gain(1, this.master), effects: gain(1, this.master), music: gain(1, this.master) };
    this.noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate); const d = this.noise.getChannelData(0); let b = 0;
    for (let i = 0; i < d.length; i++) { b = (b + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = b * 3.2 + (Math.random() * 2 - 1) * 0.12; }
    const loop = (type: BiquadFilterType, f: number, q: number, v: number) => { const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; s.playbackRate.value = 0.8 + Math.random() * 0.4; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; s.connect(fl); const g = gain(v, this.buses.ambience); fl.connect(g); s.start(); return { g, fl }; };
    ({ g: this.windGain, fl: this.windTone } = loop('lowpass', 420, 0.4, 0.3)); this.whistle = loop('bandpass', 760, 9, 0.05).g; this.statics = loop('highpass', 2400, 0.7, 0).g; this.fire = loop('bandpass', 1400, 0.6, 0).g; this.water = loop('bandpass', 620, 0.35, 0).g; ({ g: this.rain, fl: this.rainTone } = loop('bandpass', 2600, 0.3, 0)); loop('bandpass', 5200, 14, 0.008);
    this.hum = gain(0, this.buses.ambience); for (const [f, v] of [[49, 0.5], [98.4, 0.3], [147, 0.12]]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; o.connect(lp); lp.connect(gain(v, this.hum)); o.start(); }
    this.setLevels(this.levels); sounds.attach(c, this.buses.effects);
  }
  setLevels(s: Pick<Settings, 'master' | Bus>) { this.levels = s; if (!this.ctx) return; const t = this.ctx.currentTime; this.master.gain.setTargetAtTime(s.master, t, 0.08); for (const b of ['ambience', 'effects', 'music'] as const) this.buses[b].gain.setTargetAtTime(s[b], t, 0.08); }

  /** Distances drive the positional beds; `tension` thins the music out near the relay. */
  update(dt: number, gust: number, dist: { generator: number; relay: number; fire: number; stream?: number; /** Rain, and how much of it is overhead. */ rain?: number; open?: number }, music: boolean) {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    const t = c.currentTime, near = (d: number, r: number) => Math.max(0, 1 - d / r) ** 2;
    this.windGain.gain.setTargetAtTime(0.16 + gust * 0.13, t, 0.6); this.windTone.frequency.setTargetAtTime(260 + gust * 220, t, 0.8); this.whistle.gain.setTargetAtTime(Math.max(0, gust - 1) * 0.1, t, 0.8);
    this.hum.gain.setTargetAtTime(near(dist.generator, 42) * 0.32, t, 0.3); this.statics.gain.setTargetAtTime(near(dist.relay, 16) * 0.12, t, 0.3); this.fire.gain.setTargetAtTime(near(dist.fire, 12) * 0.25, t, 0.2); this.water.gain.setTargetAtTime(near(dist.stream ?? 1e4, 46) * 0.4, t, 0.4);
    this.rain.gain.setTargetAtTime((dist.rain ?? 0) * 0.5, t, 0.5); this.rainTone.frequency.setTargetAtTime(900 + 1900 * (dist.open ?? 1), t, 0.4); // under a roof it is a dull drumming
    if (dist.rain) this.birdTimer = 9; // birds sit still in the rain
    if ((this.birdTimer -= dt) < 0) { this.birdTimer = 7 + Math.random() * 16; const f = 2100 + Math.random() * 900; for (let i = 0; i < 2 + Math.random() * 3; i++) this.tone(f * (1 - i * 0.04), 0.1, 0.012, 'sine', this.buses.ambience, i * 0.17, f * 1.25); }
    if (music && (this.chordTimer -= dt) < 0) this.playChord();
  }
  private playChord() { // slow original pad: D minor colours over a drone
    const c = this.ctx!, chords = [[73.4, 146.8, 220, 261.6], [73.4, 174.6, 220, 329.6], [58.3, 146.8, 233.1, 293.7], [65.4, 130.8, 196, 311.1]], len = 11; this.chordTimer = len - 2.5;
    for (const f of chords[this.chord++ % chords.length]) for (const det of [-5, 5]) { const o = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det; lp.type = 'lowpass'; lp.frequency.setValueAtTime(180, c.currentTime); lp.frequency.linearRampToValueAtTime(620, c.currentTime + len / 2); lp.frequency.linearRampToValueAtTime(160, c.currentTime + len); g.gain.setValueAtTime(0, c.currentTime); g.gain.linearRampToValueAtTime(0.035, c.currentTime + 3.5); g.gain.linearRampToValueAtTime(0, c.currentTime + len); o.connect(lp).connect(g).connect(this.buses.music); o.start(); o.stop(c.currentTime + len); }
  }
  private tone(f: number, dur: number, vol: number, type: OscillatorType, bus: AudioNode, delay = 0, to = f) { const c = this.ctx; if (!c) return; const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.02); }
  private burst(f: number, q: number, dur: number, vol: number, delay = 0, type: BiquadFilterType = 'bandpass') { const c = this.ctx; if (!c) return; const t = c.currentTime + delay, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(fl).connect(g).connect(this.buses.effects); s.start(t, Math.random() * 3, dur + 0.05); }

  footstep(surface: Surface, power: number) {
    if (!this.ctx) return;
    const v = (0.35 + 0.65 * power) * 1.1, r = 0.88 + Math.random() * 0.24;
    if (surface === 'wood') { this.burst(210 * r, 1.4, 0.12, v); this.tone(95 * r, 0.09, 0.12 * v, 'sine', this.buses.effects); }
    else if (surface === 'concrete') { this.burst(900 * r, 0.8, 0.06, v * 0.7); this.burst(160 * r, 1, 0.08, v * 0.8); }
    else if (surface === 'water') { this.burst(760 * r, 0.6, 0.2, v * 0.6); this.burst(1700 * r, 0.5, 0.26, v * 0.35, 0.05); this.burst(260 * r, 0.8, 0.14, v * 0.6); }
    else if (surface === 'snow') { this.burst(1250 * r, 0.9, 0.13, v * 0.42); this.burst(640 * r, 0.8, 0.12, v * 0.45, 0.04); this.burst(150 * r, 1, 0.08, v * 0.4); }
    else if (surface === 'gravel') { this.burst(2300 * r, 0.7, 0.1, v * 0.75); this.burst(1500 * r, 0.8, 0.09, v * 0.5, 0.035); this.burst(170 * r, 1, 0.08, v * 0.7); }
    else { this.burst(520 * r, 0.6, 0.11, v * 0.55); this.burst(130 * r, 1, 0.09, v); }
  }
  jump() { if (this.ctx) this.burst(700, 0.6, 0.12, 0.35); }
  land(p: number) { if (!this.ctx) return; this.burst(120, 0.8, 0.2, 1.2 * p); this.burst(1300, 0.6, 0.12, 0.4 * p); }
  ui(kind: 'hover' | 'click' | 'back') { if (!this.ctx) return; if (kind === 'hover') this.tone(1250, 0.035, 0.018, 'sine', this.buses.effects); else { this.tone(kind === 'click' ? 520 : 390, 0.09, 0.06, 'triangle', this.buses.effects, 0, kind === 'click' ? 700 : 280); this.burst(2600, 1.2, 0.03, 0.12); } }
  interact() { if (!this.ctx) return; this.burst(1800, 1, 0.05, 0.35); this.tone(330, 0.12, 0.05, 'triangle', this.buses.effects, 0.02, 440); }
  private voiceSource: AudioBufferSourceNode | null = null; private voiceToken = 0;
  /** Plays a recorded line, replacing any line still running. Missing files are skipped: subtitles carry the scene. */
  async voice(url: string) {
    this.stopVoice(); const c = this.ctx, token = this.voiceToken; if (!c) return;
    try { const r = await fetch(url); if (!r.ok) return; const b = await c.decodeAudioData(await r.arrayBuffer()); if (token !== this.voiceToken) return; const s = c.createBufferSource(); s.buffer = b; s.connect(this.buses.effects); s.start(); this.voiceSource = s; } catch { /* unreadable audio is treated as missing */ }
  }
  stopVoice() { this.voiceToken++; this.voiceSource?.stop(); this.voiceSource = null; }
  /** Radio-style blip for lines without a recorded voice. */
  dialogue() { if (!this.ctx) return; this.burst(1700, 4, 0.05, 0.3); this.burst(1500, 5, 0.04, 0.2, 0.07); }
  torch() { if (this.ctx) this.burst(3000, 2, 0.03, 0.16); }
  objective() { if (this.ctx) [293.7, 440, 587.3].forEach((f, i) => this.tone(f, 0.9, 0.055, 'triangle', this.buses.effects, i * 0.13)); }
  missionComplete() { if (this.ctx) [146.8, 220, 293.7, 349.2, 440].forEach((f, i) => this.tone(f, 3.2, 0.06, 'triangle', this.buses.music, i * 0.24)); }
  suspend() { void this.ctx?.suspend(); } resume() { void this.ctx?.resume(); }
  get running() { return this.ctx?.state === 'running'; }
}
export const audio = new AudioManager();
