import type { DialogueLine } from '../../data/dialogue/mission01';
import { VOICE } from '../../data/dialogue/voice';
import type { CharacterController } from '../characters/CharacterController';
import { DialoguePerformance, REACTION, TALK_CLIP, type PerformanceEvents } from './DialoguePerformance';

/** Directs two people through a conversation: who speaks, how it sounds on their face and hands, and how the other takes it. */
export class ConversationStage {
  performance: DialoguePerformance | null = null; private speaker: CharacterController | null = null; private listener: CharacterController | null = null;
  constructor(private readonly npc: CharacterController | null, private readonly npcName: string, private readonly player: CharacterController, private readonly playerName: string, private readonly events: PerformanceEvents = {}) {}
  line(l: DialogueLine) {
    this.speaker?.face.speak({}); this.performance = null;
    this.speaker = l.speaker === this.npcName ? this.npc : l.speaker === this.playerName ? this.player : null; this.listener = this.speaker === this.npc ? this.player : this.npc;
    const e = l.emotion ?? 'neutral', reaction = l.reaction ?? REACTION[e];
    this.performance = new DialoguePerformance(l.text, l, VOICE[l.text] ?? null, { ...this.events, onEmotion: (x, s) => { this.speaker?.face.set(x, s); this.events.onEmotion?.(x, s); } });
    if (this.speaker) { this.speaker.face.set(e, l.strength ?? 1); const g = l.gesture ?? TALK_CLIP[e]; if (g.startsWith('talk')) this.speaker.stand(g); else { this.speaker.stand('talk'); this.speaker.animation.gesture(g); } }
    if (this.listener) { this.listener.face.set(reaction, 0.8); this.listener.stand('listen'); if (l.reactionGesture) this.listener.animation.gesture(l.reactionGesture); }
  }
  update(dt: number) {
    const p = this.performance; if (!p) return; const was = p.speaking; p.update(dt); this.speaker?.face.speak(p.mouth);
    if (was && !p.speaking) this.speaker?.stand('idle'); // hands settle when the sentence is over
  }
  end() { for (const c of [this.npc, this.player]) { c?.face.speak({}); c?.face.set('neutral'); c?.stand('idle'); } this.performance = null; }
}
