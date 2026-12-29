import { expect, hold, newGame, openMenu, place, test } from './helpers';
import type { Page } from '@playwright/test';

const stored = (page: Page, key: string) => page.evaluate((k) => new Promise<any>((done) => { const o = indexedDB.open('the-last-frontier', 1); o.onsuccess = () => { const g = o.result.transaction('kv').objectStore('kv').get(k); g.onsuccess = () => { o.result.close(); done(g.result ?? null); }; }; }), key);
const row = (page: Page, group: string, option: string) => page.getByRole('radiogroup', { name: group, exact: true }).getByRole('radio', { name: option, exact: true });
const ready = (page: Page) => expect(page.locator('#preview-stage')).toHaveAttribute('data-ready', 'true');

test('preview shows movement, views and expressions for each person', async ({ page, errors }) => {
  await openMenu(page); await page.getByRole('button', { name: /^Character Selection/ }).click(); await ready(page);
  for (const m of ['Walk', 'Run', 'Crouch', 'Stand']) { await row(page, 'Movement', m).click(); await expect(row(page, 'Movement', m)).toBeChecked(); }
  await row(page, 'View', 'Kit').click(); await row(page, 'View', 'Face').click();
  for (const e of ['Angry', 'Surprised', 'Determined']) { await row(page, 'Expression', e).click(); await expect(row(page, 'Expression', e)).toBeChecked(); }
  const stage = page.locator('#preview-stage'), before = await stage.screenshot(); await stage.focus(); for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await stage.screenshot()).equals(before)).toBe(false);
  // the first-person view of the same person: their hands, then a weapon chosen from the equipment list
  await row(page, 'View', 'First person').click(); await row(page, 'In hand', 'Hands').click(); await expect(row(page, 'In hand', 'Hands')).toBeChecked(); await page.getByRole('tab', { name: 'Equipment' }).click(); await page.getByRole('button', { name: 'Look at Shikhar L2' }).click(); await expect(row(page, 'In hand', 'Marksman rifle')).toBeChecked(); await page.getByRole('tab', { name: 'Profile' }).click(); await row(page, 'View', 'Full').click();
  for (const n of ['Nandita Rao', 'Vikram Rawat']) { await page.getByRole('radio', { name: n }).click(); await ready(page); }
  expect(errors).toEqual([]);
});

test('customization persists, reaches the mission and leaves the save alone', async ({ page, errors }) => {
  await openMenu(page); await page.getByRole('button', { name: /^Character Selection/ }).click(); await ready(page); expect(await stored(page, 'save')).toBeNull();
  await page.getByRole('tab', { name: 'Uniform and kit' }).click();
  const outfit = page.getByTestId('outfit'), groups = outfit.getByRole('radiogroup'), picked: Record<string, string> = {};
  for (let i = 0; i < (await groups.count()); i++) { const g = groups.nth(i), last = g.getByRole('radio').last(); await last.click(); await expect(last).toBeChecked(); picked[(await g.getAttribute('aria-label'))!] = (await last.textContent())!; }
  await ready(page); expect(Object.keys(picked).length).toBeGreaterThan(5); expect(await stored(page, 'save')).toBeNull(); const wardrobe = await stored(page, 'wardrobe'); expect(wardrobe).toBeTruthy();
  await page.reload(); await newGame(page, 'Aditya Menon');
  const worn = await page.evaluate(() => window.__TLF__.engine.session.sim.outfit); expect(await stored(page, 'wardrobe')).toEqual(wardrobe); expect(JSON.stringify(wardrobe)).toContain(JSON.stringify(worn).slice(1, -1));
  await page.getByRole('radio').count(); await hold(page, ['KeyW'], 0.5); expect(errors).toEqual([]);
});

test('people turn to face the player, speak and listen', async ({ page, errors }) => {
  await newGame(page, 'Rohan Deshmukh'); await place(page, 3.6, 100.6, 0); await expect(page.getByTestId('prompt')).toContainText('Sodhi'); await page.keyboard.press('KeyE'); await expect(page.getByTestId('dialogue')).toBeVisible();
  // The mouth has to move while a line is being spoken.
  const mouth = () => page.evaluate(() => { let v = 0; window.__TLF__.engine.sm.scene.traverse((o: any) => { if (o.morphTargetInfluences?.length && o.visible) v += o.morphTargetInfluences.reduce((a: number, b: number) => a + Math.abs(b), 0); }); return v; });
  const seen = new Set<string>(); await expect.poll(async () => { seen.add((await mouth()).toFixed(2)); return seen.size; }, { intervals: [120] }).toBeGreaterThan(3); expect(errors).toEqual([]);
});
