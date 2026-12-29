import { expect, hold, newGame, place, test } from './helpers';
import type { Page } from '@playwright/test';

/** Plays a conversation or inspection to its end with the E key, choosing option 1 when asked. */
async function interact(page: Page, label: string) {
  await expect(page.getByTestId('prompt')).toContainText(label); await page.keyboard.press('KeyE'); const d = page.getByTestId('dialogue'); await expect(d).toBeVisible();
  for (let i = 0; i < 14 && (await d.isVisible()); i++) { await page.keyboard.press((await d.getByRole('button').count()) ? 'Digit1' : 'KeyE'); await page.waitForTimeout(350); }
  await expect(d).toBeHidden();
}
// Travel is shortened by moving the player next to each destination. The unit playthroughs walk the whole route.
test('Mission 01 can be completed in the browser', async ({ page, errors }) => {
  await newGame(page, 'Nandita Rao'); const objective = page.getByTestId('objective');
  await place(page, 0, 104, 0); await hold(page, ['KeyW', 'ShiftLeft'], 1.5); await expect(objective).toContainText('Speak with the assigned officer');
  await place(page, -9, 63, 2.36); await interact(page, 'Captain Aditya Menon'); await expect(objective).toContainText('Visit the briefing area');
  await place(page, -20, 64.6, 0); await interact(page, 'Terrain Board'); await expect(objective).toContainText('Speak with a squad member');
  await place(page, -9.4, 43.4, 0.85); await interact(page, 'Subedar Vikram Rawat'); await expect(objective).toContainText('Explore the surrounding area');
  await place(page, -46, -36, 0.9); await expect(objective).toContainText('1/2'); await expect(page.getByTestId('location')).toHaveText('Sonapani Settlement');
  await place(page, 128, 25, 0.5); await expect(objective).toContainText('Locate the communications building');
  await place(page, 92, -103, -1.5); await expect(objective).toContainText('Access the relay console');
  await place(page, 113.2, -106.6, 0); await interact(page, 'Relay Console');
  const done = page.getByRole('dialog', { name: 'Mission complete' }); await expect(done).toBeVisible(); await expect(done).toContainText('7 of 7');
  await done.getByRole('button', { name: 'Return to main menu' }).click(); await expect(page.getByRole('button', { name: /^Continue/ })).toContainText('mission complete'); expect(errors).toEqual([]);
});
