import type { MoveIntent } from '../player/PlayerState';

export type Action = 'jump' | 'camera' | 'map' | 'pause' | 'interact' | 'crouch';
const KEYS: Record<string, Action> = { Space: 'jump', KeyV: 'camera', KeyM: 'map', Escape: 'pause', KeyE: 'interact', KeyC: 'crouch' };

/** Keyboard state, edge-triggered actions and mouse look (pointer lock, or drag when the browser refuses it). */
export class InputManager {
  private readonly down = new Set<string>(); private jumpQueued = false; private dragging = false;
  private dx = 0; private dy = 0;
  crouchToggled = false; crouchToggleMode = false;
  /** Only while enabled do movement keys and the mouse drive the player. */
  enabled = false;
  private readonly off = new AbortController();

  constructor(private el: HTMLElement, private onAction: (a: Action) => boolean, private onUnlock: () => void) {
    const s = { signal: this.off.signal };
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof HTMLElement && e.target.matches('input, select, textarea') && e.code !== 'Escape')) return;
      const first = !this.down.has(e.code); this.down.add(e.code);
      const a = KEYS[e.code];
      if (this.enabled && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (!a || !first || e.repeat) return;
      if (this.enabled && a === 'jump') this.jumpQueued = true;
      if (this.enabled && a === 'crouch' && this.crouchToggleMode) this.crouchToggled = !this.crouchToggled;
      if (this.onAction(a)) e.preventDefault();
    }, s);
    addEventListener('keyup', (e) => this.down.delete(e.code), s);
    addEventListener('blur', () => this.clear(), s);
    el.addEventListener('mousedown', () => { if (!this.enabled) return; this.dragging = true; this.lock(); }, s);
    addEventListener('mouseup', () => { this.dragging = false; }, s);
    addEventListener('mousemove', (e) => { if (this.enabled && (this.locked || this.dragging) && Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) { this.dx += e.movementX; this.dy += e.movementY; } }, s);
    document.addEventListener('pointerlockchange', () => { if (!this.locked) this.onUnlock(); }, s);
  }
  get locked() { return document.pointerLockElement === this.el; }
  /** Fails quietly: Chrome refuses for about a second after ESC, and drag-look keeps working. */
  lock() { if (this.locked) return; try { void Promise.resolve(this.el.requestPointerLock()).catch(() => {}); } catch { /* unsupported */ } }
  unlock() { if (this.locked) document.exitPointerLock(); }
  clear() { this.down.clear(); this.jumpQueued = false; this.dragging = false; this.dx = this.dy = 0; }
  takeLook(): [number, number] { const r: [number, number] = [this.dx, this.dy]; this.dx = this.dy = 0; return r; }
  private axis(p: string[], n: string[]) { return (p.some((k) => this.down.has(k)) ? 1 : 0) - (n.some((k) => this.down.has(k)) ? 1 : 0); }
  intent(): MoveIntent {
    const jump = this.jumpQueued; this.jumpQueued = false;
    return { x: this.axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']), z: this.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']), sprint: this.down.has('ShiftLeft') || this.down.has('ShiftRight'), jump, crouch: this.crouchToggleMode ? this.crouchToggled : this.down.has('KeyC') };
  }
  dispose() { this.unlock(); this.off.abort(); }
}
