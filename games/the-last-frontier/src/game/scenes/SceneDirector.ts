import type { CharacterId } from '../characters/CharacterData';
import type { CombatSystem } from '../combat/CombatSystem';
import { estimateSpeech, type Direction } from '../narrative/DialoguePerformance';
import type { NPCMotion } from '../npcs/Patrol';
import type { PlayerController } from '../player/PlayerController';
import type { LivingState, StoryDirector } from '../story/StoryDirector';

export interface SceneLine extends Direction { /** Somebody of the cast. */ who: string; text: string; /** Heard over the radio, so nobody has to stand there. */ radio?: boolean }
export interface Mark { x: number; z: number; yaw: number }
/** One moment of a scene. It lasts as long as its line takes to say, plus `wait`. */
export interface Beat {
  say?: SceneLine; wait?: number;
  /** Where the player's eyes are led, if they let themselves be led: a person, or x, height above the ground, z. It holds until the next one. */ look?: string | readonly [number, number, number];
  /** Where people walk. They go back to their own business when the scene is over. */ go?: Record<string, Mark>;
}
export interface SceneState extends LivingState { objective: string | null; /** The companions walk with the player. */ joined: boolean; seconds: number; spokenWith(npc: string): boolean; /** Who fills which place. */ cast: StoryDirector['cast'] }
/**
 * A short passage in the world, seen through the player's own eyes. It asks for nothing: the player can walk off, look elsewhere, talk to somebody or skip it, and nothing is missed that the mission needs.
 * Each plays once in a campaign.
 */
export interface SceneDef {
  id: string; /** It begins inside this circle, and is over for anybody who leaves it far behind. */ at: { x: number; z: number; r: number }; /** Seconds the moment has to hold first. */ delay?: number; /** Opens from black. */ fade?: boolean; /** Begins only once the player could see this person. */ sees?: string;
  when(s: SceneState): boolean; beats(who: { player: CharacterId; squad: CharacterId; fourth: CharacterId; officer: CharacterId }): Beat[];
}
const PAUSE = 0.55, LEFT = 9;

/** Plays the scenes of a mission. Headless: it decides what is said, where people go and what there is to look at. The engine shows it and the player keeps every control. */
export class SceneDirector {
  current: SceneDef | null = null; /** A new object for every line. */ line: (SceneLine & { speaker: string }) | null = null; look: Beat['look'] | null = null;
  private beats: Beat[] = []; private left = 0; private waited = 0; private next: SceneDef | null = null; private moved = new Set<string>();
  constructor(private readonly scenes: readonly SceneDef[], private readonly d: { story: StoryDirector; combat: CombatSystem; people: ReadonlyMap<string, NPCMotion>; player: PlayerController; now(): number; /** The player is in a conversation or reading. */ busy(): boolean; /** Nothing solid stands between the player's eye and somebody. */ canSee(id: string): boolean }) {}
  /** Whether it has been played, in this or an earlier session. */ played(id: string) { return this.d.story.world.topics.has(`scene_${id}`); }

  /** Whether there is something to look at that the eyes could actually reach. Nobody is turned to face a wall. */
  get leads() { const l = this.look; return !!l && (typeof l !== 'string' || this.d.canSee(l)); }

  update(dt: number) {
    const { combat: c, player: p } = this.d;
    if (this.current) { const a = this.current.at; if (c.contact || p.down || this.d.busy() || Math.hypot(p.pos.x - a.x, p.pos.z - a.z) > a.r + LEFT) { this.end(); return; } if ((this.left -= dt) <= 0) this.advance(); return; }
    if (!this.scenes.length || c.contact || p.down || this.d.busy() || this.d.story.speaking) { this.waited = 0; return; }
    const def = this.scenes.find((s) => !this.played(s.id) && Math.hypot(p.pos.x - s.at.x, p.pos.z - s.at.z) < s.at.r && s.when(this.state) && (!s.sees || this.d.canSee(s.sees))) ?? null; if (def !== this.next) { this.next = def; this.waited = 0; }
    if (!def || (this.waited += dt) < (def.delay ?? 0)) return;
    const n = this.d.story.cast; this.d.story.world.topics.add(`scene_${def.id}`); this.d.story.hush = true; this.next = null; this.current = def; this.beats = [...def.beats(n)]; this.advance();
  }
  private get state(): SceneState { const s = this.d.story; return { has: s.has, did: s.did, decided: s.decided, objective: s.mission.current?.id ?? null, joined: this.d.combat.squad.active, seconds: this.d.now(), spokenWith: (n) => !!s.world.talks.get(n), cast: s.cast }; }
  private advance() {
    const b = this.beats.shift(); this.line = null; if (!b) { this.end(); return; } if (b.look !== undefined) this.look = b.look;
    for (const [id, m] of Object.entries(b.go ?? {})) { const n = this.d.people.get(id); if (n && !n.following) { n.mark = m; this.moved.add(id); } }
    this.left = b.wait ?? 0; if (!b.say || !this.canSpeak(b.say)) return; const who = this.d.story.who(b.say.who); this.line = { ...b.say, speaker: who ? this.d.story.name(who) : b.say.who }; this.left += estimateSpeech(b.say.text).duration + PAUSE;
  }
  /** Somebody who is hurt, frightened or too far behind keeps quiet. */
  private canSpeak(l: SceneLine) { if (l.radio) return true; const m = this.d.combat.squad.get(l.who); if (m) return !m.down && Math.hypot(m.pos.x - this.d.player.pos.x, m.pos.z - this.d.player.pos.z) < 22; const n = this.d.people.get(l.who); return !!n && (n.mood === 'routine' || n.mood === 'called'); }
  /** Over, for whatever reason: everybody goes back to what they were doing. */
  end() { if (!this.current) return; this.current = this.line = this.look = null; this.beats = []; this.d.story.hush = false; for (const id of this.moved) { const n = this.d.people.get(id); if (n) n.mark = null; } this.moved.clear(); }
}
