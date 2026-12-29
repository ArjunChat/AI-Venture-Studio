import { PHYSICS } from '../../app/gameConfig';

/** Fixed-step simulation with a variable-rate render callback. */
export class GameLoop {
  private raf = 0; private last = 0; private acc = 0;
  fps = 60;
  constructor(private step: (dt: number) => void, private render: (dt: number, alpha: number) => void, private ticking: () => boolean) {}
  start() { this.last = performance.now(); const f = (now: number) => { this.raf = requestAnimationFrame(f); this.frame(now); }; this.raf = requestAnimationFrame(f); }
  stop() { cancelAnimationFrame(this.raf); }
  private frame(now: number) {
    const dt = Math.min(Math.max(0, (now - this.last) / 1000), PHYSICS.maxFrame); this.last = now;
    if (dt > 0.001) this.fps += (1 / dt - this.fps) * 0.05;
    if (this.ticking()) { this.acc += dt; while (this.acc >= PHYSICS.step) { this.step(PHYSICS.step); this.acc -= PHYSICS.step; } } else this.acc = 0;
    this.render(dt, this.acc / PHYSICS.step);
  }
}
