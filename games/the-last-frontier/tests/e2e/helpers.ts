import { expect, test as base, type Page } from '@playwright/test';

declare global { interface Window { __TLF__: any } }

/** Low settings for software rendering; seeded once so tests can still check that changes persist. */
export const test = base.extend<{ errors: string[] }>({
  errors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.addInitScript(() => new Promise<void>((done) => {
      const o = indexedDB.open('the-last-frontier', 1); o.onupgradeneeded = () => o.result.createObjectStore('kv');
      o.onsuccess = () => { const t = o.result.transaction('kv', 'readwrite'), s = t.objectStore('kv'), g = s.get('settings'); g.onsuccess = () => { if (!g.result) s.put({ quality: 'low', shadows: false, resolution: 0.5 }, 'settings'); }; t.oncomplete = () => { o.result.close(); done(); }; };
    }));
    await use(errors);
    expect(errors, 'no uncaught errors or console errors').toEqual([]);
  },
});
export { expect };

export async function openMenu(page: Page) { await page.goto('/?debug'); await expect(page.getByRole('button', { name: 'New Game' })).toBeVisible({ timeout: 90_000 }); }
export async function newGame(page: Page, name: string) {
  await openMenu(page); await page.getByRole('button', { name: 'New Game' }).click();
  await page.getByRole('radio', { name }).click(); await page.getByRole('button', { name: /^Deploy as/ }).click();
  await page.getByRole('button', { name: 'Begin mission' }).click({ timeout: 90_000 }); await expect(page.getByTestId('objective')).toContainText('Enter the forward operating base');
}
export const state = (page: Page) => page.evaluate(() => { const e = window.__TLF__.engine, p = e.session.sim.player; return { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw, pitch: p.pitch, stamina: p.move.stamina, crouched: p.crouched, grounded: p.grounded, ground: e.session.sim.terrain.heightAt(p.pos.x, p.pos.z), eye: p.eye, cam: e.sm.camera.position.toArray() as number[], look: e.sm.camera.getWorldDirection(e.sm.camera.position.clone()).toArray() as number[], played: e.session.sim.playSeconds }; });
/** Holds keys for a stretch of simulated time, whatever the frame rate. */
export async function hold(page: Page, keys: string[], seconds: number) {
  const until = (await state(page)).played + seconds; for (const k of keys) await page.keyboard.down(k);
  await page.waitForFunction((t) => window.__TLF__.engine.session.sim.playSeconds >= t, until); for (const k of keys) await page.keyboard.up(k);
}
export const place = (page: Page, x: number, z: number, yaw: number) => page.evaluate(([x, z, yaw]) => { const p = window.__TLF__.engine.session.sim.player; p.teleport(x, z); p.yaw = p.bodyYaw = yaw; p.pitch = 0; }, [x, z, yaw]);
