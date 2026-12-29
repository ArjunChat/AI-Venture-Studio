import type { GameEngine } from '../game/core/GameEngine';

/** The single live engine, reachable from menu components without prop drilling. */
export const engineRef: { current: GameEngine | null } = { current: null };
export const engine = () => engineRef.current!;
