import { DIALOGUE, type DialogueLine } from '../../data/dialogue/mission01';
import { displayName, getCharacter, type CharacterId } from '../characters/CharacterData';

/** Chooses who fills each story role and which script an interaction plays. */
export class NarrativeManager {
  readonly flags = new Set<string>();
  readonly officer: CharacterId; readonly squad: CharacterId;
  constructor(readonly player: CharacterId) {
    this.officer = player === 'nandita' ? 'aditya' : 'nandita';
    this.squad = player === 'vikram' ? 'rohan' : 'vikram';
  }
  script(targetId: string, objective: string | null): DialogueLine[] {
    const n = (id: CharacterId) => displayName(getCharacter(id));
    return DIALOGUE[targetId]?.({ player: this.player, playerName: n(this.player), officerName: n(this.officer), squadName: n(this.squad), objective, flags: this.flags }) ?? [];
  }
}
