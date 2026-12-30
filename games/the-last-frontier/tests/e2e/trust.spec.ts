import { expect, openMenu, place, test } from './helpers';
import { all, eyes, load, objective, put, read, saveNow, sim, use } from './mission';

/** Real saves, written by playing: Mission 03 finished in 0.8.0, and Mission 04 as it stands before each of its objectives. */
const OLD = read('forgotten-station-0.8.0'), AT = read('lines-of-trust-0.9.0');

test('Mission 03 leads to the school kitchen, and people stand about in the rain', async ({ page, errors }) => {
  await openMenu(page); await put(page, { save: OLD.finished }); await page.reload(); await page.getByRole('button', { name: /^Campaign/ }).click({ timeout: 120_000 }); await page.getByRole('button', { name: /^Go on to the next mission/ }).click();
  await expect(page.getByRole('dialog', { name: 'Mission briefing' })).toContainText('LINES OF TRUST', { timeout: 90_000 }); await page.getByRole('button', { name: 'Begin mission' }).click(); await expect(page.getByTestId('scene')).toBeVisible({ timeout: 20_000 }); await eyes(page); await page.keyboard.press('KeyE'); await objective(page, 'Have tea');
  expect(await sim(page, (s) => [s.level.def.id, s.campaign.finished('m03_forgotten_station'), [...s.people.values()].filter((n: any) => !n.absent).length > 14])).toEqual(['devgarh', true, true]); expect(await page.evaluate(() => (window.__TLF__.engine as any).internals.world.weather.rain ?? 1)).toBeGreaterThan(0); expect(errors).toEqual([]);
});

test('an order asked for in writing is on record, and the lorries wait for those who are sent home', async ({ page, errors }) => {
  await load(page, AT.m4_order); await objective(page, 'Give Sanyal your answer'); await use(page, 'sanyal', -43.4, -0.6, /in writing/); expect(await sim(page, (s) => s.story.decided('order'))).toBe('in_writing'); await eyes(page); await saveNow(page); expect((await all(page)).save.world.decisions.order).toBe('in_writing');
  await load(page, AT.home_m4_place); expect(await sim(page, (s) => [s.parked.get('home_lorry1'), s.parked.get('yard_lorry1')])).toEqual([true, false]); expect(errors).toEqual([]);
});

test('the man at the gate can be talked to, and the yard empties', async ({ page, errors }) => {
  await load(page, AT.m4_depot); await objective(page, 'delivery'); await use(page, 'yard_gate', 23.4, 102.4, /colonel/); await expect.poll(() => sim(page, (s) => s.story.decided('depot')), { timeout: 30_000 }).toBe('talked'); await eyes(page);
  await place(page, 43.6, 113.1, 0); await use(page, 'depot_book', 43.6, 113.1); await expect.poll(() => sim(page, (s) => s.story.has('added_load'))).toBe(true); await objective(page, 'sawmill'); expect(errors).toEqual([]);
});

test('the river falls, the road goes, and what was decided stays decided', async ({ page, errors }) => {
  await load(page, AT.m4_river); await objective(page, 'Look at the river'); const o = await sim(page, (s) => { const t = s.interaction.get('pier_mark'); return [t.x, t.z]; }); await use(page, 'pier_mark', o[0] - 1.1, o[1] + 0.6); await expect.poll(() => sim(page, (s) => s.story.did('road_gone')), { timeout: 90_000 }).toBe(true); 
  await load(page, AT.m4_call); const n = await sim(page, (s) => { const p = s.people.get('officer'); return [p.x - 1, p.z + 1.2]; }); await use(page, 'officer', n[0], n[1]); const end = page.getByRole('dialog', { name: 'Mission complete' }); await expect(end).toBeVisible({ timeout: 60_000 }); await expect(end).toContainText('LINES OF TRUST');
  await end.getByRole('button', { name: 'See the campaign' }).click(); const screen = page.getByRole('region', { name: 'Campaign' }); await screen.getByRole('tab', { name: 'Record' }).click(); await expect(screen.getByTestId('evidence-written_order')).toBeVisible(); await expect(screen.getByTestId('evidence-lepcha_report')).toBeVisible(); expect((await all(page)).save.campaign.villagers).toBe('school'); expect(errors).toEqual([]);
});
