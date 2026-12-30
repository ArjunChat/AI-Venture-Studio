import { useEffect, useRef } from 'react';
import { addMission, missionById } from '../data/campaign/missions';
import { GameEngine } from '../game/core/GameEngine';
import { useGame } from '../store/gameStore';
import { usePlayer } from '../store/playerStore';
import { engineRef } from './engineRef';

/** Owns the world canvas. Remounting it (see App) rebuilds the engine at a new quality tier. */
export function Game() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // A fresh canvas per engine: a disposed WebGL context cannot be reused.
    const canvas = document.createElement('canvas'); canvas.className = 'block h-full w-full'; canvas.setAttribute('aria-label', 'Game view'); host.current!.append(canvas);
    let e: GameEngine | null = null;
    const fail = (err: unknown) => { console.error(err); useGame.setState({ error: 'The Silent Valley could not be loaded. This game needs WebGL 2 and WebAssembly; try a current version of Chrome with hardware acceleration on, then reload.' }); };
    try { const made = (e = engineRef.current = new GameEngine(canvas)), debug = new URLSearchParams(location.search); if (debug.has('debug')) Object.assign(window, { __TLF__: { engine: e, game: useGame, player: usePlayer } });
      (debug.has('debug') && debug.has('crossing') ? import('../dev/crossing').then((m) => { if (!missionById('dev_crossing')) addMission(m.CROSSING, 'm01_silent_valley'); }) : Promise.resolve()).then(() => made.boot()).catch(fail); } catch (err) { fail(err); }
    return () => { e?.dispose(); canvas.remove(); };
  }, []);
  return <div ref={host} className="absolute inset-0" />;
}
