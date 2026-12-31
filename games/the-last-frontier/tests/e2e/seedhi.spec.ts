import { expect, openMenu, place, test } from './helpers';
import { all, eyes, load, objective, press, put, read, saveNow, sim, use } from './mission';

/** Real saves, written by playing: Mission 04 finished in 0.9.0, and Mission 05 as it stands before each of its objectives. */
const OLD = read('lines-of-trust-0.9.0'), AT = read('point-of-no-return-0.10.0');
/** Stands a step away from somebody, on the side given. */
const near = (page: Parameters<typeof use>[0], id: string, dx: number, dz: number) => sim(page, eval(`(s) => { const t = s.interaction.get(${JSON.stringify(id)}); return [t.x + ${dx}, t.z + ${dz}]; }`) as (s: any) => number[]);

test('Mission 04 leads to the lorry shed, and whoever stayed below is not on the mountain', async ({ page, errors }) => {
  await openMenu(page); await put(page, { save: OLD.finished }); await page.reload(); await page.getByRole('button', { name: /^Campaign/ }).click({ timeout: 120_000 }); await page.getByRole('button', { name: /^Go on to the next mission/ }).click();
  await expect(page.getByRole('dialog', { name: 'Mission briefing' })).toContainText('POINT OF NO RETURN', { timeout: 90_000 }); await page.getByRole('button', { name: 'Begin mission' }).click(); await expect(page.getByTestId('scene')).toBeVisible({ timeout: 20_000 }); await eyes(page); await page.keyboard.press('KeyE'); await objective(page, 'Decide the way up');
  expect(await sim(page, (s) => [s.level.def.id, s.campaign.finished('m04_lines_of_trust'), s.story.decided('guard'), s.people.get('squad').absent, s.people.get('fourth').absent])).toEqual(['seedhi', true, 'vikram', true, false]); expect(errors).toEqual([]);
});

test('a lamp goes out when its switch is used, and the way through the hill is open', async ({ page, errors }) => {
  await load(page, AT.m5_up); await objective(page, 'Get up to the works'); const g = await near(page, 'gauge_drive', 0.2, -1.4); await press(page, 'gauge_drive', g[0], g[1]); await expect.poll(() => sim(page, (s) => Math.hypot(s.player.pos.x + 27, s.player.pos.z + 121) < 8), { timeout: 30_000, message: 'stands at the end of the gauge gallery' }).toBe(true); await eyes(page);
  await load(page, AT.m5_find); await place(page, -10.6, -95.6, 0); const w = await near(page, 'flood_west', -0.6, -1.1);
  await press(page, 'flood_west', w[0], w[1]); await expect.poll(() => sim(page, (s) => s.story.did('west_dark')), { timeout: 20_000 }).toBe(true); expect(errors).toEqual([]);
});

test('Devgarh is warned over the relay, and it stays in the save', async ({ page, errors }) => {
  await load(page, AT.m5_relay); await objective(page, 'Decide what Devgarh hears'); const p = await near(page, 'relay_set', -1.2, 0.2); await use(page, 'relay_set', p[0], p[1], /Switch/); await expect.poll(() => sim(page, (s) => s.story.decided('warning'))).toBe('opened'); await objective(page, 'The night shift, or the office');
  await expect.poll(() => sim(page, (s) => s.story.did('snow_down')), { timeout: 60_000 }).toBe(true); await sim(page, (s) => s.scene.end()); await eyes(page); await saveNow(page); expect((await all(page)).save.world.decisions.warning).toBe('opened'); expect(errors).toEqual([]);
});

test('the gauge clicks without a gap, and the mission ends', async ({ page, errors }) => {
  await load(page, AT.m5_gauge); const n = await near(page, 'officer', -0.9, 0.9); await use(page, 'officer', n[0], n[1]); const end = page.getByRole('dialog', { name: 'Mission complete' }); await expect(end).toBeVisible({ timeout: 60_000 }); await expect(end).toContainText('POINT OF NO RETURN');
  await load(page, AT.home_finished); await openMenu(page); await page.getByRole('button', { name: /^Campaign/ }).click({ timeout: 120_000 }); const screen = page.getByRole('region', { name: 'Campaign' }); await screen.getByRole('tab', { name: 'Record' }).click(); await expect(screen.getByTestId('evidence-certificate')).toBeVisible(); expect(errors).toEqual([]);
});
