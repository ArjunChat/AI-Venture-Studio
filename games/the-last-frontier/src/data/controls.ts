/** Every control that can be changed. Codes are KeyboardEvent.code values, or Mouse0 to Mouse4. Walking stays on WASD and the arrow keys, and Escape always pauses. */
export type Control = 'fire' | 'fireKey' | 'aim' | 'aimKey' | 'reload' | 'primary' | 'secondary' | 'holster' | 'command' | 'follow' | 'hold' | 'regroup' | 'move' | 'cover' | 'handle' | 'jump' | 'crouch' | 'interact' | 'inspect' | 'torch' | 'map';
export interface ControlDef { id: Control; label: string; group: 'Weapons' | 'Squad' | 'Movement'; code: string }
export const CONTROLS: ControlDef[] = [
  { id: 'fire', label: 'Fire', group: 'Weapons', code: 'Mouse0' }, { id: 'fireKey', label: 'Fire, keyboard', group: 'Weapons', code: 'KeyJ' }, { id: 'aim', label: 'Aim', group: 'Weapons', code: 'Mouse2' }, { id: 'aimKey', label: 'Aim, keyboard', group: 'Weapons', code: 'KeyL' },
  { id: 'reload', label: 'Reload', group: 'Weapons', code: 'KeyR' }, { id: 'inspect', label: 'Look over weapon', group: 'Weapons', code: 'KeyV' }, { id: 'primary', label: 'Rifle', group: 'Weapons', code: 'Digit1' }, { id: 'secondary', label: 'Sidearm', group: 'Weapons', code: 'Digit2' }, { id: 'holster', label: 'Sling weapon', group: 'Weapons', code: 'KeyX' },
  { id: 'command', label: 'Order menu', group: 'Squad', code: 'KeyQ' }, { id: 'follow', label: 'Follow me', group: 'Squad', code: 'KeyF' }, { id: 'hold', label: 'Hold position', group: 'Squad', code: 'KeyH' }, { id: 'regroup', label: 'Regroup', group: 'Squad', code: 'KeyG' }, { id: 'move', label: 'Move there', group: 'Squad', code: 'KeyT' }, { id: 'cover', label: 'Take cover', group: 'Squad', code: 'KeyB' }, { id: 'handle', label: 'Handle that', group: 'Squad', code: 'KeyY' },
  { id: 'jump', label: 'Jump', group: 'Movement', code: 'Space' }, { id: 'crouch', label: 'Crouch', group: 'Movement', code: 'KeyC' }, { id: 'interact', label: 'Interact', group: 'Movement', code: 'KeyE' }, { id: 'torch', label: 'Torch', group: 'Movement', code: 'KeyN' }, { id: 'map', label: 'Map', group: 'Movement', code: 'KeyM' },
];
export type Bindings = Record<Control, string>;
export const DEFAULT_BINDINGS = Object.fromEntries(CONTROLS.map((c) => [c.id, c.code])) as Bindings;
/** Never available for binding: walking, sprinting and pausing depend on them. */
export const RESERVED = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Escape', 'Tab'];
const CODE = /^(Key[A-Z]|Digit\d|Numpad\w+|F\d{1,2}|Mouse[0-4]|Space|Enter|Backspace|Comma|Period|Slash|Semicolon|Quote|BracketLeft|BracketRight|Backslash|Backquote|Minus|Equal|CapsLock|Control(Left|Right)|Alt(Left|Right))$/;
export const bindable = (code: string) => CODE.test(code) && !RESERVED.includes(code);
/** Gives a control a new key. Whoever had that key takes the old one, so nothing is ever left without a key. */
export function rebind(b: Bindings, id: Control, code: string): Bindings { if (!bindable(code)) return b; const other = CONTROLS.find((c) => c.id !== id && b[c.id] === code)?.id; return { ...b, ...(other ? { [other]: b[id] } : {}), [id]: code }; }
const SPARE = ['KeyI', 'KeyO', 'KeyP', 'KeyK', 'KeyU', 'KeyZ', 'KeyN', 'KeyV', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Comma', 'Period', 'Slash', 'Semicolon', 'Quote', 'BracketLeft', 'BracketRight', 'Backslash', 'Minus', 'Equal'];
export function sanitizeBindings(raw: unknown): Bindings {
  if (typeof raw !== 'object' || !raw) return { ...DEFAULT_BINDINGS };
  // the key that used to switch the camera now looks over the weapon
  const old = { inspect: (raw as Record<string, unknown>).camera, ...raw } as Record<string, unknown>, out: Partial<Bindings> = {}, late: ControlDef[] = [];
  for (const c of CONTROLS) { const v = old[c.id]; if (typeof v === 'string' && bindable(v)) out[c.id] = v; else late.push(c); }
  if (new Set(Object.values(out)).size !== CONTROLS.length - late.length) return { ...DEFAULT_BINDINGS };
  // controls added since the settings were stored take their usual key, or a free one if the player gave that away
  for (const c of late) { const used = new Set(Object.values(out)); out[c.id] = [c.code, ...SPARE].find((k) => !used.has(k))!; }
  return out as Bindings;
}
const NAMES: Record<string, string> = { Mouse0: 'Left mouse', Mouse1: 'Middle mouse', Mouse2: 'Right mouse', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Backquote: '`', Minus: '-', Equal: '=', ControlLeft: 'Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Alt', AltRight: 'Right Alt', CapsLock: 'Caps' };
export const keyName = (code: string) => NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
