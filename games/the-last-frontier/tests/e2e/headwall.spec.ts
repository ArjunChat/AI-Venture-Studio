import { expect, openMenu, place, test } from './helpers';
import { all, eyes, load, objective, press, put, read, saveNow, sim, use } from './mission';

/** Real saves, written by playing: Mission 05 finished in 0.10.0, and Mission 06 as it stands in the last hour, for every way it can end. */
const OLD = read('point-of-no-return-0.10.0'), AT = read('the-last-frontier-0.11.0');
const near = (page: Parameters<typeof use>[0], id: string, dx: number, dz: number) => sim(page, eval(`(s) => { const t = s.interaction.get(${JSON.stringify(id)}); return [t.x + ${dx}, t.z + ${dz}]; }`) as (s: any) => number[]);
const did = (page: Parameters<typeof use>[0], event: string, timeout = 60_000) => expect.poll(() => sim(page, eval(`(s) => s.story.did(${JSON.stringify(event)})`) as (s: any) => boolean), { timeout, message: event }).toBe(true);
const shown = (page: Parameters<typeof use>[0], name: string) => page.evaluate((n) => !window.__TLF__.engine.internals.world.gone.has(n), name);

test('Mission 05 leads up to the lake, and the lake can be read', async ({ page, errors }) => {
  await openMenu(page); await put(page, { save: OLD.finished }); await page.reload(); await page.getByRole('button', { name: /^Campaign/ }).click({ timeout: 120_000 }); await page.getByRole('button', { name: /^Go on to the next mission/ }).click();
  await expect(page.getByRole('dialog', { name: 'Mission briefing' })).toContainText('THE LAST FRONTIER', { timeout: 90_000 }); await page.getByRole('button', { name: 'Begin mission' }).click(); await objective(page, 'Look at the lake'); await eyes(page);
  const at = await near(page, 'lake_mark', 0.3, 1.5); await use(page, 'lake_mark', at[0], at[1]); await objective(page, 'Open the gate'); expect(await sim(page, (s) => [s.level.def.id, s.campaign.finished('m05_point_of_no_return')])).toEqual(['headwall', true]); expect(errors).toEqual([]);
});

test('the door is held with three wheels, and the campaign goes on into the morning after', async ({ page, errors }) => {
  await load(page, AT.hold_m6_act); for (const i of [1, 2, 3]) { const id = `valve_wheel_${i}`; await expect.poll(() => sim(page, eval(`(s) => !s.interaction.get("${id}").disabled`) as (s: any) => boolean), { timeout: 60_000 }).toBe(true); const w = await near(page, id, 0, 1.5); await press(page, id, w[0], w[1]); await did(page, `valve_${i}`); }
  await did(page, 'water_done', 90_000); await objective(page, 'Go up to the crest'); expect(await shown(page, 'town_1')).toBe(true); const o = await near(page, 'officer', 0.2, 1.3); await use(page, 'officer', o[0], o[1]);
  const end = page.getByRole('dialog', { name: 'Mission complete' }); await expect(end).toBeVisible({ timeout: 60_000 }); await end.getByRole('button', { name: /^Eleven days later/ }).click(); await expect(page.getByRole('dialog', { name: 'Mission briefing' })).toContainText('ELEVEN DAYS LATER', { timeout: 90_000 }); await page.getByRole('button', { name: 'Begin mission' }).click();
  await objective(page, 'Go through the gate'); await eyes(page); const db = await all(page); expect(db.save.campaign.ending).toBe('B'); expect(db.save.mission.missionId).toBe('coda_valley'); expect(errors).toEqual([]);
});

test('Door Four is wound shut from the wet side, and there is a way out that somebody found', async ({ page, errors }) => {
  await load(page, AT.close_m6_act); const g = await near(page, 'gallery_down', -1.4, 0); await press(page, 'gallery_down', g[0], g[1]); await expect.poll(() => sim(page, (s) => s.player.pos.x < -86)).toBe(true); await eyes(page);
  for (let i = 0; i < 4; i++) { await expect.poll(() => sim(page, (s) => !s.interaction.get('wheel_four').disabled), { timeout: 90_000 }).toBe(true); const w = await near(page, 'wheel_four', -0.2, -1.2); await press(page, 'wheel_four', w[0], w[1]); await page.waitForTimeout(400); }
  await did(page, 'four_shut', 90_000); expect(await sim(page, (s) => s.wet), 'one stands in the water').toBeGreaterThan(0.3); await saveNow(page); expect((await all(page)).save.world.events).toContain('four_shut'); await page.getByRole('button', { name: 'Resume' }).click();
  const c = await near(page, 'shaft_climb', -1.2, 0); await press(page, 'shaft_climb', c[0], c[1]); await did(page, 'shaft_out'); await expect.poll(() => sim(page, (s) => Math.hypot(s.player.pos.x + 20, s.player.pos.z - 67) < 6)).toBe(true); await did(page, 'water_done', 90_000); expect(errors).toEqual([]);
});

test('the bank goes, the valley is reached stretch by stretch, and that cannot be loaded away', async ({ page, errors }) => {
  await load(page, AT.leave_m6_act); await sim(page, (s) => { s.story.happen('word_given'); s.story.happen('dam_gone'); }); await place(page, 12, -11, Math.PI); await expect.poll(() => shown(page, 'torrent_0'), { timeout: 30_000 }).toBe(true); expect(await shown(page, 'torrent_5')).toBe(false); expect(await shown(page, 'dam')).toBe(false);
  await expect.poll(() => shown(page, 'torrent_5'), { timeout: 120_000 }).toBe(true); await expect.poll(() => shown(page, 'town_3')).toBe(false); expect(await shown(page, 'town_4'), 'the upper town keeps its lights').toBe(true); await did(page, 'lake_lost', 90_000); await objective(page, 'Go up to the crest'); await sim(page, (s) => s.scene.end()); await saveNow(page);
  const { save } = await all(page); await load(page, save); await objective(page, 'Go up to the crest'); expect(await shown(page, 'torrent_5')).toBe(true); expect(await shown(page, 'town_1')).toBe(false); expect(errors).toEqual([]);
});

test('the morning over the roofs is walked to its end, and the campaign is told as a whole', async ({ page, errors }) => {
  await load(page, AT.leave_coda); await objective(page, 'Say good morning on the ridge'); await eyes(page); expect(await sim(page, (s) => [s.level.def.id, s.combat.squad.active, s.people.get('pant').absent])).toEqual(['silent_valley_buried', false, true]);
  for (const [id, dx, dz] of [['sentry', 1.2, 0.8], ['coda_paper', 0.4, 1.3], ['elder', -1.2, -0.4], ['coda_names', 0, 1.6], ['signaller', 1, 1]] as const) { const p = await near(page, id, dx, dz); await use(page, id, p[0], p[1]); }
  const end = page.getByRole('dialog', { name: 'What became of it' }); await expect(end).toBeVisible({ timeout: 60_000 }); await expect(end).toContainText('Sonapani'); await expect(end.getByRole('button', { name: /^(Go on|Eleven days)/ })).toHaveCount(0); await end.getByRole('button', { name: 'Return to main menu' }).click();
  await page.getByRole('button', { name: /^Campaign/ }).click({ timeout: 60_000 }); const screen = page.getByRole('region', { name: 'Campaign' }); await expect(screen.getByRole('listitem')).toHaveCount(7); await expect(screen.getByText('ELEVEN DAYS LATER').first()).toBeVisible();
  // the last mission can be decided differently, and the campaign keeps its own ending
  const before = (await all(page)).save; await screen.getByRole('button', { name: /THE LAST FRONTIER/ }).click(); await expect(screen.getByRole('button', { name: 'Replay this mission' })).toBeVisible(); expect((await all(page)).save).toEqual(before); expect(before.campaign.ending).toBe('C'); expect(errors).toEqual([]);
});
