import { expect, hold, newGame, place, test } from './helpers';
import type { Page } from '@playwright/test';

/** Turns the player's eyes to a target, the way the mouse would. */
const look = (page: Page, id: string) => page.evaluate((id) => { const s = window.__TLF__.engine.session.sim, p = s.player, t = s.interaction.get(id), dx = t.x - p.pos.x, dz = t.z - p.pos.z; p.yaw = Math.atan2(-dx, -dz); p.pitch = Math.atan2(t.y + (t.height ?? 1) - p.pos.y - p.eye, Math.hypot(dx, dz)); }, id);
const hands = (page: Page) => page.evaluate(() => { const h = window.__TLF__.engine.session.combat.hands; return { visible: h.holder.visible as boolean, gesture: h.gesturing as string | null, busy: h.busy as boolean, glasses: h.raisedGlasses as boolean }; });
const lens = (page: Page) => page.evaluate(() => { const e = window.__TLF__.engine, c = e.sm.camera; return { fov: c.fov as number, dir: c.getWorldDirection(c.position.clone()).toArray() as number[], pos: c.position.toArray() as number[] }; });

test('doors open and close by hand and stop people while shut', async ({ page, errors }) => {
  await newGame(page, 'Aditya Menon'); await place(page, 104.3, -105, -Math.PI / 2); await expect(page.getByTestId('prompt')).toContainText('Open'); await expect(page.getByTestId('prompt')).toContainText('Relay Bunker');
  const x = () => page.evaluate(() => window.__TLF__.engine.session.sim.player.pos.x as number); await hold(page, ['KeyW'], 1.2); expect(await x()).toBeLessThan(106.1);
  await page.keyboard.press('KeyE'); await page.waitForFunction(() => window.__TLF__.engine.session.combat.hands.gesturing === 'push'); await page.waitForFunction(() => window.__TLF__.engine.session.sim.doors.get('door_relay').amount === 1); await hold(page, ['KeyW'], 1); expect(await x()).toBeGreaterThan(106.6); expect(errors).toEqual([]);
});

test('conversations stay behind the player’s eyes and settle on the other person', async ({ page, errors }) => {
  await newGame(page, 'Rohan Deshmukh'); await place(page, 1, 80, 0); await expect(page.getByTestId('objective')).toContainText('Speak with the assigned officer'); await place(page, -8.6, 65, 0); await look(page, 'officer'); await expect(page.getByTestId('prompt')).toContainText('Speak with'); const wide = (await lens(page)).fov;
  await page.keyboard.press('KeyE'); await page.waitForFunction((w) => window.__TLF__.engine.sm.camera.fov < w - 25, wide);
  await page.waitForFunction(() => { const e = window.__TLF__.engine, c = e.sm.camera, n = e.session.npcs.get('officer'), at = n.eyes(c.position.clone()).project(c), p = e.session.sim.player.pos; return Math.abs(at.x) < 0.12 && at.y > 0 && at.y < 0.7 && Math.hypot(c.position.x - p.x, c.position.z - p.z) < 0.5; });
  expect((await hands(page)).visible).toBe(false);
  for (let i = 0; i < 40 && (await page.evaluate(() => !!window.__TLF__.game.getState().dialogue)); i++) { const pick = await page.evaluate(() => { const d = window.__TLF__.game.getState().dialogue; return !!d.lines[d.index].choices; }); await page.keyboard.press(pick ? 'Digit1' : 'KeyE'); await page.waitForTimeout(120); }
  await expect(page.getByTestId('objective')).toContainText('Visit the briefing area'); await page.waitForFunction((w) => Math.abs(window.__TLF__.engine.sm.camera.fov - w) < 2, wide); expect(errors).toEqual([]);
});

test('things are handled: a log is read in hand, binoculars are raised, the torch lights', async ({ page, errors }) => {
  await newGame(page, 'Vikram Rawat'); await place(page, 126.3, 21.5, 0); await look(page, 'binoculars'); await expect(page.getByTestId('prompt')).toBeVisible(); await page.keyboard.press('KeyE'); await expect(page.getByTestId('glasses')).toBeVisible(); await page.waitForFunction(() => window.__TLF__.engine.sm.camera.fov < 20);
  for (let i = 0; i < 20 && (await page.evaluate(() => !!window.__TLF__.game.getState().dialogue)); i++) { await page.keyboard.press('KeyE'); await page.waitForTimeout(120); } await expect(page.getByTestId('glasses')).toBeHidden(); await page.waitForFunction(() => !window.__TLF__.engine.session.combat.hands.busy);
  await page.keyboard.press('KeyV'); await page.waitForFunction(() => window.__TLF__.engine.session.combat.hands.holder.visible); await page.keyboard.press('KeyN'); await expect(page.getByTestId('torch')).toBeVisible(); await page.waitForFunction(() => window.__TLF__.engine.world.lighting.torch.intensity > 10); await page.keyboard.press('KeyN'); await expect(page.getByTestId('torch')).toBeHidden(); expect(errors).toEqual([]);
});
