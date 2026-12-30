import { DEFAULT_BINDINGS, type Bindings, type Control } from '../../data/controls';
import type { SlotId } from '../../data/combat/weapons';
import type { MoveIntent } from '../player/PlayerState';

export type Action = Exclude<Control, 'fire' | 'fireKey' | 'aim' | 'aimKey' | 'reload' | 'inspect' | 'primary' | 'secondary' | 'holster'> | 'pause' | 'weapon' | `pick${number}`;
const WEAPON: Partial<Record<Control, SlotId | 'holster'>> = { primary: 'primary', secondary: 'secondary', holster: 'holster' };

/** Keyboard and mouse state, edge-triggered actions and mouse look (pointer lock, or drag when the browser refuses it). The mouse only fires while the pointer is locked: a drag to look around must never be a shot. */
export class InputManager {
  private readonly down = new Set<string>(); private jumpQueued = false; private dragging = false;
  private dx = 0; private dy = 0;
  private reloadQueued = false; private inspectQueued = false; private selectQueued: SlotId | 'holster' | null = null; private aimToggled = false; private controls = new Map<string, Control>(); private codes: Bindings = DEFAULT_BINDINGS;
  aimToggleMode = false; /** While the order menu is open, number keys choose orders. */ menuOpen = false;
  crouchToggled = false; crouchToggleMode = false;
  /** Only while enabled do movement keys and the mouse drive the player. */
  enabled = false;
  private readonly off = new AbortController();

  constructor(private el: HTMLElement, private onAction: (a: Action) => boolean, private onUnlock: () => void) {
    const s = { signal: this.off.signal }; this.bind(DEFAULT_BINDINGS);
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof HTMLElement && e.target.matches('input, select, textarea') && e.code !== 'Escape')) return;
      const first = !this.down.has(e.code); this.down.add(e.code);
      if (this.enabled && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (first && !e.repeat && this.press(e.code)) e.preventDefault();
    }, s);
    addEventListener('keyup', (e) => this.down.delete(e.code), s);
    addEventListener('blur', () => this.clear(), s);
    el.addEventListener('mousedown', (e) => { if (!this.enabled) return; if (this.locked) { this.down.add(`Mouse${e.button}`); this.press(`Mouse${e.button}`); } else { this.dragging = true; this.lock(); } }, s);
    addEventListener('mouseup', (e) => { this.dragging = false; this.down.delete(`Mouse${e.button}`); }, s);
    el.addEventListener('contextmenu', (e) => e.preventDefault(), s);
    el.addEventListener('wheel', (e) => { if (this.enabled && this.locked && Math.abs(e.deltaY) > 3) this.onAction('weapon'); }, { ...s, passive: true });
    addEventListener('mousemove', (e) => { if (this.enabled && (this.locked || this.dragging) && Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) { this.dx += e.movementX; this.dy += e.movementY; } }, s);
    document.addEventListener('pointerlockchange', () => { if (!this.locked) this.onUnlock(); else if (!this.wanted) document.exitPointerLock(); }, s);
  }
  bind(b: Bindings) { this.codes = b; this.controls = new Map(Object.entries(b).map(([id, code]) => [code, id as Control])); }
  /** Returns whether the press meant something. */
  private press(code: string): boolean {
    if (code === 'Escape') return this.onAction('pause'); const digit = /^Digit([1-6])$/.exec(code); if (this.enabled && this.menuOpen && digit) return this.onAction(`pick${Number(digit[1])}`);
    const c = this.controls.get(code); if (!c) return false;
    if (c === 'fire' || c === 'fireKey') return false; if (c === 'aim' || c === 'aimKey') { if (this.enabled && this.aimToggleMode) this.aimToggled = !this.aimToggled; return false; }
    if (c === 'reload') { if (this.enabled) this.reloadQueued = true; return this.enabled; } if (c === 'inspect') { if (this.enabled) this.inspectQueued = true; return this.enabled; } const w = WEAPON[c]; if (w) { if (this.enabled) this.selectQueued = w; return this.enabled; }
    if (this.enabled && c === 'jump') this.jumpQueued = true; if (this.enabled && c === 'crouch' && this.crouchToggleMode) this.crouchToggled = !this.crouchToggled;
    return this.onAction(c as Action);
  }
  selectWeapon(s: SlotId | 'holster') { this.selectQueued = s; }
  private held(...c: Control[]) { return c.some((x) => this.down.has(this.codes[x])); }
  get locked() { return document.pointerLockElement === this.el; }
  /** Fails quietly: Chrome refuses for about a second after ESC, and drag-look keeps working. */
  /** The browser grants the mouse a moment after it was asked. If a menu has opened by then, it is given back at once. */ private wanted = false;
  lock() { this.wanted = true; if (this.locked) return; try { void Promise.resolve(this.el.requestPointerLock()).catch(() => {}); } catch { /* unsupported */ } }
  unlock() { this.wanted = false; if (this.locked) document.exitPointerLock(); }
  clear() { this.down.clear(); this.jumpQueued = this.reloadQueued = this.inspectQueued = this.aimToggled = false; this.selectQueued = null; this.dragging = false; this.dx = this.dy = 0; }
  takeLook(): [number, number] { const r: [number, number] = [this.dx, this.dy]; this.dx = this.dy = 0; return r; }
  private axis(p: string[], n: string[]) { return (p.some((k) => this.down.has(k)) ? 1 : 0) - (n.some((k) => this.down.has(k)) ? 1 : 0); }
  intent(): MoveIntent {
    const jump = this.jumpQueued, reload = this.reloadQueued, inspect = this.inspectQueued, select = this.selectQueued; this.jumpQueued = this.reloadQueued = this.inspectQueued = false; this.selectQueued = null;
    return { x: this.axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']), z: this.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']), sprint: this.down.has('ShiftLeft') || this.down.has('ShiftRight'), jump, crouch: this.crouchToggleMode ? this.crouchToggled : this.held('crouch'),
      fire: this.held('fire', 'fireKey'), aim: this.aimToggleMode ? this.aimToggled : this.held('aim', 'aimKey'), reload, inspect, select };
  }
  dispose() { this.unlock(); this.off.abort(); }
}
