import { CHARACTERS } from '../../data/characters/characters';
import type { DialogueContext, DialogueLine } from '../../data/dialogue/mission01';
import type { LivingState } from '../story/StoryDirector';
import { displayName, getCharacter, type CharacterId } from '../characters/CharacterData';

/** Chooses who fills each story role and which script an interaction plays. */
export class NarrativeManager {
  readonly flags = new Set<string>();
  readonly officer: CharacterId; readonly squad: CharacterId;
  /** Whoever is left joins as the fourth member. */ readonly fourth: CharacterId;
  constructor(readonly player: CharacterId, private readonly scripts: Record<string, (c: DialogueContext) => DialogueLine[]> = {}) {
    this.officer = player === 'nandita' ? 'aditya' : 'nandita';
    this.squad = player === 'vikram' ? 'rohan' : 'vikram';
    this.fourth = CHARACTERS.find((c) => ![player, this.officer, this.squad].includes(c.id))!.id;
  }
  script(targetId: string, objective: string | null, story: LivingState): DialogueLine[] {
    const n = (id: CharacterId) => displayName(getCharacter(id));
    return this.scripts[targetId]?.({ player: this.player, playerName: n(this.player), officerName: n(this.officer), squadName: n(this.squad), fourthName: n(this.fourth), fourth: this.fourth, objective, flags: this.flags, story, squad: this.squad, officer: this.officer }) ?? [];
  }
}
