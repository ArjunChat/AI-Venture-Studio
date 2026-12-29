import type { CSSProperties, ReactNode } from 'react';
import { CONTROLS, keyName } from '../../data/controls';
import { useSettings } from '../../store/settingsStore';
import { audio } from '../../game/audio/AudioManager';

export function MenuButton({ children, onClick, disabled, back, autoFocus, note }: { children: ReactNode; onClick(): void; disabled?: boolean; back?: boolean; autoFocus?: boolean; note?: string }) {
  return <button className="menu-row" disabled={disabled} autoFocus={autoFocus} onMouseEnter={() => !disabled && audio.ui('hover')} onClick={() => { audio.ui(back ? 'back' : 'click'); onClick(); }}><span>{children}</span>{note && <span className="font-body text-sm font-normal tracking-normal text-ash">{note}</span>}</button>;
}
export const Key = ({ children }: { children: ReactNode }) => <kbd className="key">{children}</kbd>;

export function Slider({ label, value, min, max, step, format, onChange }: { label: string; value: number; min: number; max: number; step: number; format(v: number): string; onChange(v: number): void }) {
  return <label className="grid grid-cols-[1fr_minmax(9rem,16rem)_4rem] items-center gap-5 py-1.5"><span>{label}</span><input type="range" min={min} max={max} step={step} value={value} style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as CSSProperties} onChange={(e) => onChange(Number(e.target.value))} /><span className="text-right font-display text-lg tabular-nums text-ash">{format(value)}</span></label>;
}
export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange(v: T): void }) {
  return <div role="radiogroup" aria-label={label} className="flex items-center justify-between gap-5 py-1.5"><span>{label}</span><div className="flex">{options.map((o) => <button key={o.value} role="radio" aria-checked={value === o.value} onClick={() => { audio.ui('click'); onChange(o.value); }} className={`border-b-2 px-4 py-1 font-display text-lg ${value === o.value ? 'border-brass text-bone' : 'border-bone/15 text-ash hover:text-bone'}`}>{o.label}</button>)}</div></div>;
}
export const Toggle = ({ label, value, onChange }: { label: string; value: boolean; onChange(v: boolean): void }) => <Choice label={label} value={value ? 'on' : 'off'} options={[{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }]} onChange={(v) => onChange(v === 'on')} />;

/** The keys as they are set right now. */
export function Controls() {
  const b = useSettings((s) => s.bindings), rows: [string[], string][] = [[['W', 'A', 'S', 'D'], 'Move'], [['Mouse'], 'Look'], [['Shift'], 'Sprint'], ...CONTROLS.filter((c) => !/Key$/.test(c.id)).map((c): [string[], string] => [[keyName(b[c.id])], c.label]), [['Esc'], 'Pause']];
  return <dl className="grid grid-cols-[auto_1fr_auto_1fr] items-center gap-x-4 gap-y-2 text-ash">{rows.map(([k, v]) => <div key={v} className="contents"><dt className="flex gap-1">{k.map((x) => <Key key={x}>{x}</Key>)}</dt><dd>{v}</dd></div>)}</dl>;
}
export const duration = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
