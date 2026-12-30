import { useEffect, useState, type ReactNode } from 'react';
import { bindable, CONTROLS, DEFAULT_BINDINGS, keyName, rebind, type Control } from '../../data/controls';
import { SENSES } from '../../game/ai/Perception';
import { useSettings } from '../../store/settingsStore';
import { DifficultyChoice } from '../ui/DifficultyChoice';
import { Choice, MenuButton, Slider, Toggle } from '../ui/controls';

const Group = ({ title, children }: { title: string; children: ReactNode }) => <section><h3 className="mb-2 border-b border-bone/15 pb-1.5 font-display text-2xl font-medium">{title}</h3>{children}</section>;
const UNSEEN = [`People see clearly to ${SENSES.range} metres in front of them, and only half notice things at the edge of their view. They cannot see behind them.`, 'Crouching halves how visible you are. Standing still helps, sprinting hurts, thick forest hides. A lit torch makes you easier to notice. Before dawn everybody is harder to see.', `A walk can be heard ${SENSES.steps.walking} metres away, a sprint ${SENSES.steps.sprinting}, a crouched step ${SENSES.steps.crouched}. Walls and rocks muffle it.`, 'The arcs around the crosshair point to whoever is noticing you. A full arc means they are certain.', 'Break the line of sight and wait. They search where they last saw you, then go back to work.'];
const NOTE = { low: 'For integrated graphics: sparse vegetation, short shadows, reduced resolution.', medium: 'Balanced for a typical desktop.', high: 'Dense forest and grass, contact shading and long shadows. Needs a dedicated graphics card.', ultra: 'Longest view of detailed trees, sharpest shadows. For fast graphics cards.' } as const;
/** One row per control. Click, then press the new key or mouse button; a key already in use changes places. */
function Bindings() {
  const { bindings, update } = useSettings(), [wait, setWait] = useState<Control | null>(null);
  useEffect(() => {
    if (!wait) return; const take = (code: string, e: Event) => { e.preventDefault(); e.stopImmediatePropagation(); if (code === 'Escape') { setWait(null); return; } if (!bindable(code)) return; update({ bindings: rebind(bindings, wait, code) }); setWait(null); }, key = (e: KeyboardEvent) => take(e.code, e), mouse = (e: MouseEvent) => take(`Mouse${e.button}`, e), stop = (e: Event) => e.preventDefault();
    addEventListener('keydown', key, true); addEventListener('mousedown', mouse, true); addEventListener('contextmenu', stop, true); return () => { removeEventListener('keydown', key, true); removeEventListener('mousedown', mouse, true); setTimeout(() => removeEventListener('contextmenu', stop, true), 200); };
  }, [wait, bindings, update]);
  return <><p className="pb-2 text-sm text-ash">Move with W A S D or the arrow keys, sprint with Shift, pause with Esc. Select any other control to change it.</p>{(['Weapons', 'Squad', 'Movement'] as const).map((g) => <div key={g} className="mb-3"><h4 className="font-display text-lg text-ash">{g}</h4><div className="grid gap-x-10 sm:grid-cols-2">{CONTROLS.filter((c) => c.group === g).map((c) => <div key={c.id} className="flex items-center justify-between py-1"><span>{c.label}</span><button aria-label={`Change ${c.label}, now ${keyName(bindings[c.id])}`} onClick={() => setWait(c.id)} className={`key ${wait === c.id ? '!border-brass text-brass' : ''}`}>{wait === c.id ? 'Press a key' : keyName(bindings[c.id])}</button></div>)}</div></div>)}<MenuButton onClick={() => update({ bindings: DEFAULT_BINDINGS })}>Restore default keys</MenuButton></>;
}
const pct = (v: number) => `${Math.round(v * 100)}%`;
export function SettingsScreen({ onBack, inGame }: { onBack(): void; inGame?: boolean }) {
  const s = useSettings(), u = s.update;
  return (
    <section className="scroller fade absolute inset-0 z-20 overflow-auto bg-ink/94 px-[clamp(1.5rem,6vw,6rem)] py-12"><div className="enter max-w-6xl">
      <h2 className="font-display text-6xl font-semibold">Settings</h2>
      <div className="mt-8 grid gap-x-16 gap-y-9 lg:grid-cols-2">
        <Group title="Graphics">
          <Choice label="Quality" value={s.quality} options={[{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }, { value: 'ultra', label: 'Ultra' }]} onChange={(quality) => u({ quality })} />
          <p className="pb-1 text-sm text-ash">{inGame ? 'A new quality level is applied when you return to the main menu.' : 'Changing quality reloads the valley when you go back to the menu.'}</p>
          <p className="pb-1 text-sm text-ash">{NOTE[s.quality]}</p>
          <Toggle label="Shadows" value={s.shadows} onChange={(shadows) => u({ shadows })} />
          <Slider label="Render resolution" value={s.resolution} min={0.5} max={1} step={0.05} format={pct} onChange={(resolution) => u({ resolution })} />
          <Toggle label="Lower resolution when the frame rate drops" value={s.adaptive} onChange={(adaptive) => u({ adaptive })} />
          <Slider label="Field of view" value={s.fov} min={60} max={100} step={1} format={(v) => `${v}°`} onChange={(fov) => u({ fov })} />
          <Toggle label="Show frame rate" value={s.showFps} onChange={(showFps) => u({ showFps })} />
        </Group>
        <Group title="Sound">
          <Slider label="Master volume" value={s.master} min={0} max={1} step={0.05} format={pct} onChange={(master) => u({ master })} />
          <Slider label="Ambience" value={s.ambience} min={0} max={1} step={0.05} format={pct} onChange={(ambience) => u({ ambience })} />
          <Slider label="Effects" value={s.effects} min={0} max={1} step={0.05} format={pct} onChange={(effects) => u({ effects })} />
          <Slider label="Music" value={s.music} min={0} max={1} step={0.05} format={pct} onChange={(music) => u({ music })} />
          <Toggle label="Large dialogue text" value={s.subtitlesLarge} onChange={(subtitlesLarge) => u({ subtitlesLarge })} />
        </Group>
        <Group title="Camera and movement">
          <Slider label="Mouse sensitivity" value={s.sensitivity} min={0.2} max={3} step={0.05} format={(v) => v.toFixed(2)} onChange={(sensitivity) => u({ sensitivity })} />
          <Toggle label="Invert vertical look" value={s.invertY} onChange={(invertY) => u({ invertY })} />
          <Slider label="Head and weapon sway" value={s.cameraSway} min={0} max={1} step={0.05} format={pct} onChange={(cameraSway) => u({ cameraSway })} />
          <Toggle label="Lean in during conversations" value={s.closeFraming} onChange={(closeFraming) => u({ closeFraming })} />
          <Toggle label="Let scenes turn your view" value={s.guidedLook} onChange={(guidedLook) => u({ guidedLook })} />
          <Choice label="Crouch" value={s.crouchToggle ? 'toggle' : 'hold'} options={[{ value: 'hold', label: 'Hold' }, { value: 'toggle', label: 'Toggle' }]} onChange={(v) => u({ crouchToggle: v === 'toggle' })} />
        </Group>
        <Group title="Mission">
          <DifficultyChoice />
          <Choice label="Aim" value={s.aimToggle ? 'toggle' : 'hold'} options={[{ value: 'hold', label: 'Hold the button' }, { value: 'toggle', label: 'Press to switch' }]} onChange={(v) => u({ aimToggle: v === 'toggle' })} />
          <Toggle label="Crosshair" value={s.crosshair} onChange={(crosshair) => u({ crosshair })} />
          <Toggle label="Show who is noticing you" value={s.awarenessHints} onChange={(awarenessHints) => u({ awarenessHints })} />
          <Toggle label="Squad panel" value={s.squadPanel} onChange={(squadPanel) => u({ squadPanel })} />
          <Slider label="HUD size" value={s.hudScale} min={0.8} max={1.3} step={0.05} format={pct} onChange={(hudScale) => u({ hudScale })} />
          <Slider label="HUD opacity" value={s.hudOpacity} min={0.4} max={1} step={0.05} format={pct} onChange={(hudOpacity) => u({ hudOpacity })} />
        </Group>
        <Group title="Staying unseen"><ul className="space-y-1.5 text-ash">{UNSEEN.map((t) => <li key={t}>{t}</li>)}</ul></Group>
        <div className="lg:col-span-2"><Group title="Controls"><Bindings /></Group></div>
      </div>
      <div className="mt-8 max-w-xs"><MenuButton onClick={s.reset}>Restore defaults</MenuButton><MenuButton back onClick={onBack}>{inGame ? 'Back to pause menu' : 'Return to menu'}</MenuButton></div>
    </div></section>
  );
}
