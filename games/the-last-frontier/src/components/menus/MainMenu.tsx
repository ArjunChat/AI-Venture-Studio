import { useState } from 'react';
import { engine } from '../../app/engineRef';
import { GAME } from '../../app/gameConfig';
import { missionOf } from '../../app/mission';
import { getCharacter } from '../../game/characters/CharacterData';
import { useGame, type MenuScreen } from '../../store/gameStore';
import { MenuButton } from '../ui/controls';

export function MainMenu() {
  const { save, characterId, trouble } = useGame(), [confirm, setConfirm] = useState(false);
  const go = (screen: MenuScreen, startAfterSelect = false) => useGame.setState({ screen, startAfterSelect });
  const current = getCharacter(characterId);
  return (
    <section className="scrim-left fade absolute inset-0 flex flex-col justify-between overflow-auto px-[clamp(1.5rem,6vw,6rem)] py-[clamp(1.5rem,6vh,4rem)]">
      <header className="enter">
        <h1 className="font-display text-[clamp(3.2rem,8.2vw,7.4rem)] font-bold leading-[.84] tracking-[-.01em]">THE LAST<br />FRONTIER</h1>
        <p className="mt-6 max-w-[34rem] font-display text-[clamp(.95rem,1.25vw,1.2rem)] font-medium leading-snug tracking-[.09em] text-brass">{GAME.subtitle}</p>
      </header>
      <nav aria-label="Main menu" className="enter my-8 max-w-md" style={{ animationDelay: '.12s' }}>
        {confirm ? <>
          <p className="mb-4 max-w-sm text-lg leading-snug">Starting a new game replaces the saved game for {getCharacter(save!.characterId).name}, with its campaign and replays.</p>
          <MenuButton autoFocus onClick={() => go('characters', true)}>Replace save and start</MenuButton><MenuButton back onClick={() => setConfirm(false)}>Keep my save</MenuButton>
        </> : <>
          {trouble && <p role="status" className="mb-4 max-w-sm leading-snug text-brass">{trouble === 'newer' ? 'Your saved game was made by a newer version of this game. Reload the page to get that version. A copy of the save is kept.' : save ? 'Your last save could not be read. Continue goes back to the last checkpoint.' : 'Your last save could not be read, and there is no checkpoint. A copy of it is kept.'}</p>}
          {save && <MenuButton autoFocus onClick={() => void engine().start(save.characterId, save)} note={`${getCharacter(save.characterId).shortRank} ${getCharacter(save.characterId).name}, ${save.mission.finished ? 'mission complete' : missionOf(save.mission.missionId).def.objectives[save.mission.index].title.toLowerCase()}`}>Continue</MenuButton>}
          <MenuButton autoFocus={!save} onClick={() => (save ? setConfirm(true) : go('characters', true))}>New Game</MenuButton>
          {!save && <MenuButton disabled onClick={() => {}} note="No saved game yet">Continue</MenuButton>}
          <MenuButton onClick={() => go('campaign')} note={save ? missionOf(save.mission.missionId).def.title : undefined}>Campaign</MenuButton>
          <MenuButton onClick={() => go('characters')} note={`${current.shortRank} ${current.name}`}>Character Selection</MenuButton>
          <MenuButton onClick={() => go('settings')}>Settings</MenuButton><MenuButton onClick={() => go('credits')}>Credits</MenuButton><MenuButton back onClick={() => go('exit')}>Exit</MenuButton>
        </>}
      </nav>
      <footer className="flex flex-wrap justify-between gap-4 text-sm text-ash"><span>Best played with headphones, in Chrome, with a mouse and keyboard.</span><span>Version {GAME.version}, First-person build</span></footer>
    </section>
  );
}
