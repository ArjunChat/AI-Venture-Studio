import type { Page } from '@playwright/test';
import { expect, hold, newGame, place, state, test } from './helpers';

const said = (page: Page, text: string) => page.waitForFunction((t) => window.__TLF__.engine.session.sim.scene.line?.text.includes(t), text, { timeout: 60_000 });
const known = (page: Page) => page.evaluate(() => { const w = window.__TLF__.engine.session.sim.story.world; return { intel: [...w.intel] as string[], topics: [...w.topics] as string[] }; });
/** The camera is where the player's eyes are, whatever is being shown. */
const inTheHead = async (page: Page) => { const s = await state(page); expect(Math.hypot(s.cam[0] - s.x, s.cam[2] - s.z)).toBeLessThan(0.45); expect(Math.abs(s.cam[1] - s.y - s.eye)).toBeLessThan(0.3); };
/** Stands somewhere and looks straight at a thing. */
const lookAt = async (page: Page, id: string, x: number, z: number) => {
  await place(page, x, z, 0); await page.waitForTimeout(400);
  await page.evaluate((id) => { const s = window.__TLF__.engine.session.sim, p = s.player, o = s.interaction.get(id); p.yaw = p.bodyYaw = Math.atan2(-(o.x - p.pos.x), -(o.z - p.pos.z)); p.pitch = Math.atan2(o.y + o.height - p.pos.y - p.eye, Math.hypot(o.x - p.pos.x, o.z - p.pos.z)); }, id);
};

test('scenes are seen through the player\'s eyes and let go at once', async ({ page, errors }) => {
  test.setTimeout(240_000); expect(errors).toEqual([]); await newGame(page, 'Captain Aditya Menon'); const scene = page.getByTestId('scene');
  await expect(scene).toHaveAttribute('data-scene', 'arrival'); await expect(scene).toHaveAttribute('data-guided', 'true'); await inTheHead(page);
  await said(page, 'Whoever is on the lower road'); await expect(page.getByTestId('barks')).toContainText('Walk up the middle');
  await hold(page, ['KeyW'], 0.4); await expect(scene, 'walking takes the view back').toHaveAttribute('data-guided', 'false'); const before = (await state(page)).yaw; await page.waitForTimeout(700); expect((await state(page)).yaw).toBeCloseTo(before, 5);
  // the sentry steps out, and the view turns to him
  await place(page, 1.4, 106.5, 0.9); await said(page, 'fence posts'); await expect(scene).toHaveAttribute('data-guided', 'true');
  await page.waitForFunction(() => { const s = window.__TLF__.engine.session.sim, p = s.player, n = s.people.get('sentry'); return Math.abs(Math.atan2(-(n.x - p.pos.x), -(n.z - p.pos.z)) - p.yaw) < 0.12; }, null, { timeout: 60_000 }); await inTheHead(page);
  await page.keyboard.press('KeyE'); await expect(scene, 'one key ends it').toHaveCount(0); await expect(page.getByTestId('objective')).toContainText('Enter the forward operating base');
  expect((await known(page)).topics.sort()).toEqual(['scene_arrival', 'scene_gate']);
});

test('the three clues can be read, are kept with the save, and ask for nothing', async ({ page, errors }) => {
  test.setTimeout(240_000); expect(errors).toEqual([]); await newGame(page, 'Major Nandita Rao'); await page.evaluate(() => { const s = window.__TLF__.engine.session.sim; s.scene.end(); for (const x of ['gate', 'falling_in', 'relay_room']) s.story.world.topics.add(`scene_${x}`); });
  for (const [id, label, x, z, last] of [['relay_sign', 'Enamel Sign', 108, -106.5, 'KEY OUT BEFORE SH'], ['generator_tag', 'Steel Tag', 48.95, -35.35, 'HW 07'], ['gate_register', 'Gate Register', 7.6, 97.4, 'company stamp']] as const) {
    await lookAt(page, id, x, z); await expect(page.getByText(label)).toBeVisible({ timeout: 20_000 }); await page.keyboard.press('KeyE'); const box = page.getByRole('dialog'); await expect(box).toBeVisible();
    await expect(async () => { if (!(await box.textContent())!.includes(last)) await page.keyboard.press('KeyE'); await expect(box).toContainText(last, { timeout: 700 }); }).toPass({ timeout: 40_000 }); await expect(async () => { await page.keyboard.press('KeyE'); await expect(box).toBeHidden({ timeout: 700 }); }).toPass({ timeout: 40_000 });
  }
  expect((await known(page)).intel).toEqual(['half_sign', 'filed_tag', 'staff_car']); await expect(page.getByTestId('objective')).toContainText('Speak with the assigned officer');
  await page.evaluate(() => window.__TLF__.engine.save()); const stored = await page.evaluate(() => new Promise<string[]>((done) => { const o = indexedDB.open('the-last-frontier', 1); o.onsuccess = () => { const g = o.result.transaction('kv').objectStore('kv').get('save'); g.onsuccess = () => { o.result.close(); done(g.result.world.intel); }; }; })); expect(stored).toEqual(['half_sign', 'filed_tag', 'staff_car']);
});
