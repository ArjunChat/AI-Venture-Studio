import { useState } from 'react';
import { useGame } from '../../store/gameStore';

const TIPS = ['Crouch behind walls and rocks. You see less, and so do they.', 'Your stamina returns fastest when you stand still.', 'The power line runs from the outpost all the way to the relay station.', 'Look at a door to open it. It swings away from you and waits if someone is in the way.', 'Someone still lights a hearth in Sonapani every morning.'];
export function LoadingScreen() {
  const { progress, loadingLabel } = useGame(), [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]);
  return (
    <section role="status" className="graticule absolute inset-0 z-40 flex flex-col justify-end bg-ink p-[clamp(1.5rem,6vw,6rem)]">
      <p className="max-w-xl font-display text-[clamp(1.6rem,3vw,2.6rem)] font-medium leading-tight">{tip}</p>
      <div className="mt-10 flex items-baseline justify-between text-ash"><span>{loadingLabel}</span><span className="font-display text-xl tabular-nums">{Math.round(progress * 100)}%</span></div>
      <div className="mt-2 h-[2px] bg-bone/15"><div className="h-full origin-left bg-brass transition-transform duration-500" style={{ transform: `scaleX(${progress})` }} /></div>
    </section>
  );
}
