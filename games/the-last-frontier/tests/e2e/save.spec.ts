import { expect, newGame, openMenu, place, state, test } from './helpers';

test('a saved game resumes after a reload', async ({ page, errors }) => {
  await newGame(page, 'Vikram Rawat'); await place(page, 1, 80, 0.7); await expect(page.getByTestId('objective')).toContainText('Speak with the assigned officer');
  await page.keyboard.press('KeyV'); await expect(page.getByTestId('camera-mode')).toContainText('First person'); await page.waitForTimeout(800);
  await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Save game' }).click(); await expect(page.getByRole('button', { name: 'Save game' })).toContainText('Saved'); const a = await state(page);
  await page.reload(); await page.getByRole('button', { name: /^Continue/ }).click({ timeout: 90_000 }); await expect(page.getByTestId('hud')).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId('hud')).toContainText('Sub. Vikram Rawat'); await expect(page.getByTestId('objective')).toContainText('Speak with the assigned officer'); await expect(page.getByTestId('camera-mode')).toContainText('First person');
  const b = await state(page); expect(b.x).toBeCloseTo(a.x, 1); expect(b.z).toBeCloseTo(a.z, 1); expect(b.yaw).toBeCloseTo(a.yaw, 2); expect(errors).toEqual([]);
});

test('a corrupt save is ignored instead of crashing', async ({ page, errors }) => {
  await openMenu(page);
  await page.evaluate(() => new Promise<void>((r) => { const o = indexedDB.open('the-last-frontier', 1); o.onsuccess = () => { const t = o.result.transaction('kv', 'readwrite'); t.objectStore('kv').put({ version: 1, characterId: 'nobody', player: 'broken' }, 'save'); t.objectStore('kv').put({ quality: 'ultra', shadows: 'maybe', resolution: 0.5 }, 'settings'); t.oncomplete = () => { o.result.close(); r(); }; }; }));
  await page.reload(); await expect(page.getByRole('button', { name: 'New Game' })).toBeVisible({ timeout: 150_000 }); await expect(page.getByRole('button', { name: /^Continue/ })).toBeDisabled(); expect(errors).toEqual([]);
});
