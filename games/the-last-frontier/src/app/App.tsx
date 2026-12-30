import { useEffect, useState } from 'react';
import { CharacterSelect } from '../components/character/CharacterSelect';
import { CompletionScreen } from '../components/hud/CompletionScreen';
import { DialogueWindow } from '../components/hud/DialogueWindow';
import { FailedScreen } from '../components/hud/FailedScreen';
import { LoadoutScreen } from '../components/hud/LoadoutScreen';
import { Hud } from '../components/hud/Hud';
import { MapScreen } from '../components/hud/MapScreen';
import { SceneFrame } from '../components/hud/SceneFrame';
import { MissionIntro } from '../components/hud/MissionIntro';
import { CampaignScreen } from '../components/menus/CampaignScreen';
import { Credits } from '../components/menus/Credits';
import { ExitScreen } from '../components/menus/ExitScreen';
import { LoadingScreen } from '../components/menus/LoadingScreen';
import { MainMenu } from '../components/menus/MainMenu';
import { PauseMenu } from '../components/menus/PauseMenu';
import { SettingsScreen } from '../components/menus/SettingsScreen';
import { audio } from '../game/audio/AudioManager';
import { useGame } from '../store/gameStore';
import { useSettings, type SettingsQuality } from '../store/settingsStore';
import { useWardrobe } from '../store/wardrobeStore';
import { engine } from './engineRef';
import { Game } from './Game';

export function App() {
  const { phase, screen, overlay, error } = useGame(), hydrated = useSettings((s) => s.hydrated), quality = useSettings((s) => s.quality);
  const [built, setBuilt] = useState<SettingsQuality | null>(null);
  useEffect(() => { void useSettings.getState().hydrate(); void useWardrobe.getState().hydrate(); const f = () => audio.unlock(); addEventListener('pointerdown', f); addEventListener('keydown', f); return () => { removeEventListener('pointerdown', f); removeEventListener('keydown', f); }; }, []);
  // The valley is rebuilt for a new quality tier only from the main menu, never mid-mission.
  useEffect(() => { if (hydrated && quality !== built && (built === null || (phase === 'menu' && screen === 'main'))) { useGame.setState({ phase: 'loading', progress: 0 }); setBuilt(quality); } }, [hydrated, quality, built, phase, screen]);
  const menu = () => useGame.setState({ screen: 'main' });
  return (
    <main className="relative h-full w-full overflow-hidden bg-ink">
      {built && <Game key={built} />}
      {phase === 'menu' && screen === 'main' && <MainMenu />}
      {phase === 'menu' && screen === 'campaign' && <CampaignScreen />}
      {phase === 'menu' && screen === 'characters' && <CharacterSelect />}
      {phase === 'menu' && screen === 'settings' && <SettingsScreen onBack={menu} />}
      {phase === 'menu' && screen === 'credits' && <Credits />}
      {phase === 'menu' && screen === 'exit' && <ExitScreen />}
      {phase === 'playing' && <>
        <Hud />
        <SceneFrame />
        {overlay === 'dialogue' && <DialogueWindow />}
        {overlay === 'intro' && <MissionIntro />}
        {overlay === 'map' && <MapScreen />}
        {overlay === 'pause' && <PauseMenu />}
        {overlay === 'settings' && <SettingsScreen onBack={() => engine().overlay('pause')} inGame />}
        {overlay === 'loadout' && <LoadoutScreen />}
        {overlay === 'failed' && <FailedScreen />}
        {overlay === 'complete' && <CompletionScreen />}
      </>}
      {phase === 'loading' && !error && <LoadingScreen />}
      {error && <div role="alert" className="absolute inset-0 z-50 grid place-items-center bg-ink/95 p-8"><div className="max-w-lg"><h2 className="font-display text-4xl font-semibold">Something went wrong</h2><p className="mt-4 text-lg text-ash">{error}</p><button className="menu-row mt-6" onClick={() => location.reload()}>Reload the game</button></div></div>}
    </main>
  );
}
