import type { ReactNode } from 'react';
import { useSettings } from '../../store/settingsStore';
import { Choice, Controls, MenuButton, Slider, Toggle } from '../ui/controls';

const Group = ({ title, children }: { title: string; children: ReactNode }) => <section><h3 className="mb-2 border-b border-bone/15 pb-1.5 font-display text-2xl font-medium">{title}</h3>{children}</section>;
const NOTE = { low: 'For integrated graphics: sparse vegetation, short shadows, reduced resolution.', medium: 'Balanced for a typical desktop.', high: 'Dense forest and grass, contact shading and long shadows. Needs a dedicated graphics card.', ultra: 'Longest view of detailed trees, sharpest shadows. For fast graphics cards.' } as const;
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
          <Slider label="First-person sway" value={s.cameraSway} min={0} max={1} step={0.05} format={pct} onChange={(cameraSway) => u({ cameraSway })} />
          <Choice label="Crouch" value={s.crouchToggle ? 'toggle' : 'hold'} options={[{ value: 'hold', label: 'Hold' }, { value: 'toggle', label: 'Toggle' }]} onChange={(v) => u({ crouchToggle: v === 'toggle' })} />
        </Group>
        <Group title="Controls"><div className="pt-2"><Controls /></div></Group>
      </div>
      <div className="mt-8 max-w-xs"><MenuButton onClick={s.reset}>Restore defaults</MenuButton><MenuButton back onClick={onBack}>{inGame ? 'Back to pause menu' : 'Return to menu'}</MenuButton></div>
    </div></section>
  );
}
