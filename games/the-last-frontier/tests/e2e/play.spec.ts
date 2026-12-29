import { expect, hold, newGame, place, state, test } from './helpers';

test('walk, sprint, jump, crouch and mouse look with real input', async ({ page, errors }) => {
  await newGame(page, 'Rohan Deshmukh');
  const a = await state(page); await hold(page, ['KeyW'], 1.5); const b = await state(page), walked = a.z - b.z;
  expect(walked).toBeGreaterThan(2.5); expect(Math.abs(b.y - b.ground)).toBeLessThan(0.3);
  await hold(page, ['KeyW', 'ShiftLeft'], 1.5); const c = await state(page); expect(b.z - c.z).toBeGreaterThan(walked * 1.4); expect(c.stamina).toBeLessThan(95);
  await hold(page, ['KeyD'], 1); expect((await state(page)).x).toBeGreaterThan(c.x + 1); await hold(page, ['KeyA'], 1); await hold(page, ['KeyS'], 1); expect((await state(page)).z).toBeGreaterThan(c.z + 1);

  await page.evaluate(() => { const w = window as any, p = w.__TLF__.engine.session.sim.player; w.peak = 0; const u = p.update.bind(p); p.update = (i: unknown, d: number) => { u(i, d); w.peak = Math.max(w.peak, p.pos.y - w.__TLF__.engine.session.sim.terrain.heightAt(p.pos.x, p.pos.z)); }; });
  await page.keyboard.press('Space'); await expect.poll(() => page.evaluate(() => (window as any).peak)).toBeGreaterThan(0.7); await expect.poll(async () => (await state(page)).grounded).toBe(true);
  await page.keyboard.down('KeyC'); await expect.poll(async () => (await state(page)).crouched).toBe(true); await page.keyboard.up('KeyC'); await expect.poll(async () => (await state(page)).crouched).toBe(false);

  // Mouse look works through pointer lock or drag.
  const before = await state(page); await page.mouse.move(480, 300); await page.mouse.down(); await page.mouse.move(600, 320, { steps: 6 }); await page.mouse.up();
  await expect.poll(async () => Math.abs((await state(page)).yaw - before.yaw)).toBeGreaterThan(0.05);
  expect(errors).toEqual([]);
});

test('cameras, collision, map and pause', async ({ page, errors }) => {
  await newGame(page, 'Aditya Menon');
  // Switching camera leaves the player exactly where and how they were.
  await place(page, 0, 110, 0.4); await expect(page.getByTestId('camera-mode')).toContainText('Third person'); await page.waitForTimeout(1500); const t = await state(page);
  await page.keyboard.press('KeyV'); await expect(page.getByTestId('camera-mode')).toContainText('First person'); await expect.poll(async () => (await state(page)).body).toBe(false); await page.waitForTimeout(1500);
  const f = await state(page); for (const k of ['x', 'z', 'yaw', 'pitch'] as const) expect(f[k]).toBeCloseTo(t[k], 2);
  expect(Math.hypot(f.cam[0] - f.x, f.cam[2] - f.z)).toBeLessThan(0.3); expect(Math.hypot(t.cam[0] - t.x, t.cam[2] - t.z)).toBeGreaterThan(1.5);
  await page.keyboard.press('KeyV'); await expect.poll(async () => (await state(page)).body).toBe(true);

  // The command block's south wall stops a sprint.
  await place(page, -23, 74, 0); await hold(page, ['KeyW', 'ShiftLeft'], 3); const wall = await state(page); expect(wall.z).toBeGreaterThan(66); expect(wall.z).toBeLessThan(73);

  await page.keyboard.press('KeyM'); await expect(page.getByRole('dialog', { name: 'Map' })).toBeVisible(); await expect(page.getByTestId('map-player')).toBeVisible(); await expect(page.getByTestId('map-objective')).toBeAttached();
  const w0 = (await page.getByTestId('map').locator('canvas').boundingBox())!.width; await page.getByRole('button', { name: 'Zoom in' }).click(); await expect.poll(async () => (await page.getByTestId('map').locator('canvas').boundingBox())!.width).toBeGreaterThan(w0 * 1.2);
  await page.keyboard.press('KeyM'); await expect(page.getByRole('dialog', { name: 'Map' })).toBeHidden();

  await page.keyboard.press('Escape'); await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible(); const frozen = await state(page); await page.waitForTimeout(1200); expect((await state(page)).played).toBe(frozen.played);
  await page.getByRole('button', { name: 'Settings' }).click(); await page.getByRole('button', { name: 'Back to pause menu' }).click(); await page.getByRole('button', { name: 'Resume' }).click(); await expect(page.getByRole('dialog', { name: 'Paused' })).toBeHidden(); expect(errors).toEqual([]);
});
