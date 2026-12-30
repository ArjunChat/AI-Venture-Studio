import type { DialogueLine } from '../../data/dialogue/mission01';
import { VOICE } from '../../data/dialogue/voice';
import type { CharacterController } from '../characters/CharacterController';
import { DialoguePerformance, REACTION, TALK_CLIP, type PerformanceEvents } from './DialoguePerformance';

/** Directs a conversation seen through the player's eyes: how the other person speaks with face and hands, and how they take what the player says. */
export class ConversationStage {
  performance: DialoguePerformance | null = null; private speaker: CharacterController | null = null; private listening = false;
  constructor(private readonly npc: CharacterController | null, /** What the other person is called, before and after they have said their name. */ private readonly names: readonly string[], private readonly events: PerformanceEvents = {}) {}
  line(l: DialogueLine) {
    this.speaker?.face.speak({}); this.performance = null;
    this.speaker = this.names.includes(l.speaker) ? this.npc : null; this.listening = !this.speaker;
    const e = l.emotion ?? 'neutral', reaction = l.reaction ?? REACTION[e];
    this.performance = new DialoguePerformance(l.text, l, VOICE[l.text] ?? null, { ...this.events, onEmotion: (x, s) => { this.speaker?.face.set(x, s); this.events.onEmotion?.(x, s); } });
    if (this.speaker) { this.speaker.face.set(e, l.strength ?? 1); const g = l.gesture ?? TALK_CLIP[e]; if (g.startsWith('talk')) this.speaker.stand(g); else { this.speaker.stand('talk'); this.speaker.animation.gesture(g); } }
    if (this.listening && this.npc) { this.npc.face.set(reaction, 0.8); this.npc.stand('listen'); if (l.reactionGesture) this.npc.animation.gesture(l.reactionGesture); }
  }
  update(dt: number) {
    const p = this.performance; if (!p) return; const was = p.speaking; p.update(dt); this.speaker?.face.speak(p.mouth);
    if (was && !p.speaking) this.speaker?.stand('idle'); // hands settle when the sentence is over
  }
  end() { const c = this.npc; c?.face.speak({}); c?.face.set('neutral'); c?.stand('idle'); this.performance = null; }
}
