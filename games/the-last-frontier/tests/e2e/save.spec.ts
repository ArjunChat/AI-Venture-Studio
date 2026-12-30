import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, newGame, openMenu, place, state, test } from './helpers';

test('a saved game resumes after a reload', async ({ page, errors }) => {
  await newGame(page, 'Vikram Rawat'); await place(page, 1, 80, 0.7); await expect(page.getByTestId('objective')).toContainText('Speak with the assigned officer');
  await page.waitForTimeout(800);
  await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Save game' }).click(); await expect(page.getByRole('button', { name: 'Save game' })).toContainText('Saved'); const a = await state(page);
  await page.reload(); await page.getByRole('button', { name: /^Continue/ }).click({ timeout: 90_000 }); await expect(page.getByTestId('hud')).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId('hud')).toContainText('Sub. Vikram Rawat'); await expect(page.getByTestId('objective')).toContainText('Speak with the assigned officer');
  const b = await state(page); expect(b.x).toBeCloseTo(a.x, 1); expect(b.z).toBeCloseTo(a.z, 1); expect(b.yaw).toBeCloseTo(a.yaw, 2); expect(errors).toEqual([]);
});

test('a game saved in third person by an older version continues in first person', async ({ page, errors }) => {
  await newGame(page, 'Nandita Rao'); await place(page, 1, 80, 0.7); await expect(page.getByTestId('objective')).toContainText('Speak with the assigned officer'); await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Save game' }).click(); await expect(page.getByRole('button', { name: 'Save game' })).toContainText('Saved');
  // what the last version wrote: a camera mode, no doors, and a key for switching the camera
  await page.goto('/viewer.html'); await page.evaluate(() => new Promise<void>((r) => { const o = indexedDB.open('the-last-frontier', 1); o.onsuccess = () => { const t = o.result.transaction('kv', 'readwrite'), s = t.objectStore('kv'), g = s.get('save'), c = s.get('settings'); g.onsuccess = () => { const v = g.result; v.player.cameraMode = 'tps'; delete v.doors; s.put(v, 'save'); }; c.onsuccess = () => { const v = c.result, { inspect: _i, torch: _t, ...rest } = v.bindings ?? {}; s.put({ ...v, bindings: { ...rest, camera: 'KeyI' } }, 'settings'); }; t.oncomplete = () => { o.result.close(); r(); }; }; }));
  await page.goto('/?debug'); await page.getByRole('button', { name: /^Continue/ }).click({ timeout: 90_000 }); await expect(page.getByTestId('hud')).toBeVisible({ timeout: 90_000 }); await expect(page.getByTestId('objective')).toContainText('Speak with the assigned officer');
  await page.waitForTimeout(500); const s = await state(page); expect(s.x).toBeCloseTo(1, 0); expect(s.z).toBeCloseTo(80, 0); expect(Math.hypot(s.cam[0] - s.x, s.cam[2] - s.z)).toBeLessThan(0.35);
  await page.keyboard.press('KeyI'); await page.waitForFunction(() => window.__TLF__.engine.session.sim.combat.arsenal.inspecting > 0 && window.__TLF__.engine.session.combat.hands.holder.visible); expect(errors).toEqual([]);
});

test('a corrupt save is ignored instead of crashing', async ({ page, errors }) => {
  await openMenu(page);
  await page.evaluate(() => new Promise<void>((r) => { const o = indexedDB.open('the-last-frontier', 1); o.onsuccess = () => { const t = o.result.transaction('kv', 'readwrite'); t.objectStore('kv').put({ version: 1, characterId: 'nobody', player: 'broken' }, 'save'); t.objectStore('kv').put({ quality: 'ultra', shadows: 'maybe', resolution: 0.5 }, 'settings'); t.oncomplete = () => { o.result.close(); r(); }; }; }));
  await page.reload(); await expect(page.getByRole('button', { name: 'New Game' })).toBeVisible({ timeout: 150_000 }); await expect(page.getByRole('button', { name: /^Continue/ })).toBeDisabled(); expect(errors).toEqual([]);
});

const RELEASED = JSON.parse(readFileSync(new URL('../fixtures/saves-0.5.0.json', import.meta.url), 'utf8'));
const put = (page: Page, o: Record<string, unknown>) => page.evaluate((o) => new Promise<void>((r) => { const q = indexedDB.open('the-last-frontier', 1); q.onsuccess = () => { const t = q.result.transaction('kv', 'readwrite'); for (const [k, v] of Object.entries(o)) t.objectStore('kv').put(v, k); t.oncomplete = () => { q.result.close(); r(); }; }; }), o);
const get = (page: Page, key: string) => page.evaluate((key) => new Promise<any>((r) => { const q = indexedDB.open('the-last-frontier', 1); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get(key); g.onsuccess = () => { q.result.close(); r(g.result); }; }; }), key);

test('a game saved by version 0.5.0 continues, and its file is kept', async ({ page, errors }) => {
  const old = RELEASED['0.5.0-rohan-survey']; await openMenu(page); await put(page, { save: old }); await page.reload();
  await page.getByRole('button', { name: /^Continue/ }).click({ timeout: 150_000 }); await expect(page.getByTestId('objective')).toContainText('Locate the communications building', { timeout: 90_000 });
  await expect(page.getByTestId('hud')).toContainText('Rohan Deshmukh'); const s = await state(page); expect(Math.hypot(s.x - old.player.x, s.z - old.player.z)).toBeLessThan(0.6);
  await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Save game' }).click(); await expect(page.getByRole('button', { name: 'Save game' })).toContainText('Saved');
  const now = await get(page, 'save'); expect(now.version).toBe(2); expect(now.campaign).toMatchObject({ mission: 'm01_silent_valley', completed: [], villagers: 'devgarh' }); expect(await get(page, 'backup_v1')).toEqual(old); expect(errors).toEqual([]);
});

test('a damaged save gives way to the checkpoint and the player is told', async ({ page, errors }) => {
  await openMenu(page); await put(page, { save: { version: 2, characterId: 'nobody' }, checkpoint: RELEASED['0.5.0-vikram-finished'] }); await page.reload();
  await expect(page.getByRole('status')).toContainText('Continue goes back to the last checkpoint', { timeout: 150_000 }); await expect(page.getByRole('button', { name: /^Continue/ })).toContainText('mission complete'); await expect(page.getByRole('button', { name: /^Continue/ })).toBeEnabled();
  expect(await get(page, 'unreadable')).toEqual({ version: 2, characterId: 'nobody' }); expect(errors).toEqual([]);
});
