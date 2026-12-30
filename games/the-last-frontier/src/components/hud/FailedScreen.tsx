import { useState } from 'react';
import { engine } from '../../app/engineRef';
import { useMission } from '../../app/mission';
import { displayName, getCharacter } from '../../game/characters/CharacterData';
import { useGame } from '../../store/gameStore';
import { useSettings } from '../../store/settingsStore';
import { DifficultyChoice } from '../ui/DifficultyChoice';
import { MenuButton } from '../ui/controls';

/** Shown when the player is incapacitated. Nothing is lost beyond the last checkpoint. */
export function FailedScreen() {
  const { defeat } = useMission(), who = useGame((g) => g.characterId), finished = useGame((g) => g.finished), [busy, setBusy] = useState(false), go = (f: () => Promise<void>) => { setBusy(true); void f(); }, difficulty = useSettings((s) => s.difficulty);
  return <section role="dialog" aria-label="Mission failed" className="fade absolute inset-0 z-10 grid items-center overflow-auto bg-ink/88 px-[clamp(1.5rem,9vw,10rem)] py-12"><div className="max-w-2xl"><h2 className="enter font-display text-[clamp(3rem,6vw,5.4rem)] font-semibold leading-[.9]">You are down</h2><p className="mt-5 text-xl leading-relaxed">{displayName(getCharacter(who))} {defeat[0]}</p><p className="mt-2 text-lg text-ash">{defeat[1]}</p>
    <div className="mt-7 max-w-sm"><MenuButton autoFocus disabled={busy} onClick={() => go(() => engine().restart('checkpoint'))}>Restart from checkpoint</MenuButton><MenuButton disabled={busy || finished} onClick={() => go(() => engine().restart('mission'))} note={finished ? 'Finished. Replay it from the campaign screen' : undefined}>Restart mission</MenuButton><MenuButton back disabled={busy} onClick={() => go(() => engine().quitToMenu())}>Return to main menu</MenuButton></div><div className="mt-8 max-w-xl border-t border-bone/15 pt-4"><DifficultyChoice key={difficulty} /></div></div></section>;
}
