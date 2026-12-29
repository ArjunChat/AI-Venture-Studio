import { useGame } from '../../store/gameStore';
import { MenuButton } from '../ui/controls';

/** Browsers only let a page close itself if a script opened it, so this tries and then says what to do. */
export function ExitScreen() {
  return <section className="fade absolute inset-0 grid place-items-center bg-ink/92 p-8"><div className="enter w-full max-w-md"><h2 className="font-display text-5xl font-semibold">Leave the valley?</h2><p className="mt-4 text-lg text-ash">Your progress is saved in this browser. If the window stays open after you exit, it is safe to close the tab.</p><div className="mt-6"><MenuButton onClick={() => window.close()}>Exit game</MenuButton><MenuButton back autoFocus onClick={() => useGame.setState({ screen: 'main' })}>Return to menu</MenuButton></div></div></section>;
}
