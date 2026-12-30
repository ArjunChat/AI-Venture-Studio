import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, hold, openMenu, place, state, test } from './helpers';

const RELEASED = JSON.parse(readFileSync(new URL('../fixtures/saves-0.5.0.json', import.meta.url), 'utf8'));
type Db = Record<string, any>;
const put = (page: Page, o: Db) => page.evaluate((o) => new Promise<void>((r) => { const q = indexedDB.open('the-last-frontier', 1); q.onsuccess = () => { const t = q.result.transaction('kv', 'readwrite'); for (const [k, v] of Object.entries(o)) t.objectStore('kv').put(v, k); t.oncomplete = () => { q.result.close(); r(); }; }; }), o);
const all = (page: Page): Promise<Db> => page.evaluate(() => new Promise<any>((r) => { const q = indexedDB.open('the-last-frontier', 1); q.onsuccess = () => { const s = q.result.transaction('kv').objectStore('kv'), k = s.getAllKeys(), v = s.getAll(); v.onsuccess = () => { q.result.close(); r(Object.fromEntries((k.result as string[]).map((x, i) => [x, v.result[i]]))); }; }; }));
const memory = (page: Page) => page.evaluate(() => { const i = window.__TLF__.engine.internals.scene.renderer.info; return { geometries: i.memory.geometries as number, textures: i.memory.textures as number, programs: i.programs.length as number }; });
const begin = async (page: Page) => { await page.getByRole('button', { name: 'Begin mission' }).click({ timeout: 90_000 }); await expect(page.getByTestId('hud')).toBeVisible(); };

// The second mission here is a bare test field, fetched only for this address. It stands in for missions that do not exist yet.
test('one mission leads to the next with everything known, and the graphics memory of the old place is freed', async ({ page, errors }) => {
  await openMenu(page); await put(page, { save: RELEASED['0.5.0-rohan-finished'] }); await page.goto('/?debug&crossing'); await expect(page.getByRole('button', { name: /^Continue/ })).toContainText('mission complete', { timeout: 120_000 });
  const cross = async () => { expect(await page.evaluate(() => window.__TLF__.engine.advance())).toBe(true); await begin(page); await page.waitForTimeout(1200); };
  await cross(); expect(await page.evaluate(() => { const e = window.__TLF__.engine; return [e.internals.world.level.def.id, e.session.sim.pkg.def.id, e.session.sim.campaign.finished('m01_silent_valley'), e.session.sim.story.has('kestrel_message')]; })).toEqual(['dev_field', 'dev_crossing', true, true]);
  const a = await state(page); expect(Math.abs(a.y - a.ground)).toBeLessThan(0.2); expect(Math.hypot(a.cam[0] - a.x, a.cam[2] - a.z), 'seen through the eyes').toBeLessThan(0.35); expect(a.cam[1] - a.y).toBeGreaterThan(1.4); await hold(page, ['KeyW'], 1); expect((await state(page)).z).toBeLessThan(a.z - 1);
  const db = await all(page); expect(db.save.mission.missionId).toBe('dev_crossing'); expect(db['start:dev_crossing'].mission.index).toBe(0); expect(db.before.mission).toMatchObject({ missionId: 'm01_silent_valley', finished: true }); expect(db.save.campaign.evidence.kestrel_recording).toBeDefined(); expect(db.save.world.decisions).toEqual(RELEASED['0.5.0-rohan-finished'].world.decisions);
  // reload in the second mission, and finish it
  await page.reload(); await page.getByRole('button', { name: /^Continue/ }).click({ timeout: 120_000 }); await expect(page.getByTestId('objective')).toContainText('Reach the far marker', { timeout: 90_000 });
  await place(page, 0, -34, 0); await expect(page.getByRole('dialog', { name: 'Mission complete' })).toBeVisible(); await page.getByRole('button', { name: 'Return to main menu' }).click(); await expect(page.getByRole('button', { name: /^Continue/ })).toContainText('mission complete');
  expect((await all(page)).save.campaign.completed.map((c: any) => c.id)).toEqual(['m01_silent_valley', 'dev_crossing']);
  // back and forth between the valley and the field
  const seen: { valley: any; field: any }[] = [], old = JSON.stringify(RELEASED['0.5.0-rohan-finished']);
  for (let i = 0; i < 2; i++) { const valley = await page.evaluate(async (s) => { const e = window.__TLF__.engine; await e.start('rohan', { ...JSON.parse(s), version: 2, campaign: { mission: 'm01_silent_valley', completed: [{ id: 'm01_silent_valley', at: 1 }], evidence: {}, people: { aditya: 'with_us', nandita: 'with_us', rohan: 'with_us', vikram: 'with_us' }, villagers: 'devgarh', ending: null } }); return e.internals.world.level.def.id; }, old); expect(valley).toBe('silent_valley'); await page.waitForTimeout(1500); const v = await memory(page); await cross(); seen.push({ valley: v, field: await memory(page) }); }
  expect(seen[1].valley.geometries).toBeLessThan(seen[0].valley.geometries * 1.03 + 5); expect(seen[1].valley.textures, JSON.stringify(seen)).toBeLessThanOrEqual(seen[0].valley.textures); expect(seen[1].field.geometries).toBeLessThan(seen[0].field.geometries + 8); expect(seen[1].field.textures, JSON.stringify(seen)).toBeLessThanOrEqual(seen[0].field.textures);
  expect(errors).toEqual([]);
});
