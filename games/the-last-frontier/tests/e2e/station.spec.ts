import { expect, openMenu, place, test } from './helpers';
import { all, eyes, load, objective, put, read, saveNow, sim, use } from './mission';

/** Real saves, written by playing: Mission 02 finished in 0.7.0, and Mission 03 as it stands before each of its objectives. */
const OLD = read('ghost-signal-0.7.0'), AT = read('forgotten-station-0.8.0');

test('Mission 02 leads to the cold fire, and the station opens to whoever knows the name of the pass', async ({ page, errors }) => {
  await openMenu(page); await put(page, { save: OLD.finished }); await page.reload(); await page.getByRole('button', { name: /^Campaign/ }).click({ timeout: 120_000 }); await page.getByRole('button', { name: /^Go on to the next mission/ }).click();
  await expect(page.getByRole('dialog', { name: 'Mission briefing' })).toContainText('THE FORGOTTEN STATION', { timeout: 90_000 }); await page.getByRole('button', { name: 'Begin mission' }).click(); await expect(page.getByTestId('scene')).toBeVisible({ timeout: 20_000 }); await eyes(page); await page.keyboard.press('KeyE'); await objective(page, 'cold fire');
  expect(await sim(page, (s) => [s.level.def.id, s.campaign.finished('m02_ghost_signal')])).toEqual(['station', true]); const said = await use(page, 'officer', 0.4, 106, /./, /Give me the pen/); expect(said).toContain('Stanzin'); await objective(page, 'Follow the one'); expect(await sim(page, (s) => s.story.decided('stanzin'))).toBe('vouched');
  await load(page, AT.m3_enter); await objective(page, 'Get into the station'); expect(await sim(page, (s) => s.doors.get('door_station').isOpen)).toBe(false); await use(page, 'milestone', -3.4, 28.8); await use(page, 'door_tube', 1.3, 1.7, /Cold Stair/); await objective(page, 'who lives here'); await expect.poll(() => sim(page, (s) => s.doors.get('door_station').isOpen)).toBe(true);
  await place(page, 0, -9, 0); await expect.poll(() => page.evaluate(() => window.__TLF__.engine.internals.world.deep), { timeout: 20_000 }).toBeGreaterThan(0.9); await eyes(page); expect(errors).toEqual([]);
});

test('the shaft takes the player down from black and nobody is left behind', async ({ page, errors }) => {
  await load(page, AT.m3_enter); await page.evaluate(() => { const s = window.__TLF__.engine.session.sim, p = s.player, t = s.interaction.get('shaft_head'); s.scene.end(); p.teleport(t.x - 0.2, t.z + 1.7); p.yaw = p.bodyYaw = 0; p.pitch = -0.4; }); await expect(page.getByTestId('prompt')).toContainText('Climb down'); await page.keyboard.press('KeyE');
  await objective(page, 'who lives here'); expect(await sim(page, (s) => [s.story.decided('station_entry'), s.story.has('shaft'), s.player.pos.y < 49])).toEqual(['unnoticed', true, true]); await eyes(page); expect(await sim(page, (s) => Math.max(...s.combat.squad.members.map((m: any) => Math.hypot(m.pos.x - s.player.pos.x, m.pos.z - s.player.pos.z))))).toBeLessThan(9); expect(errors).toEqual([]);
});

test('the water comes, the door is wound shut, and it stays shut after a reload', async ({ page, errors }) => {
  await load(page, AT.m3_decide); await objective(page, 'Decide what happens'); await use(page, 'pant', await sim(page, (s) => s.people.get('pant').x + 1.4), await sim(page, (s) => s.people.get('pant').z - 0.9), /go on working/); await expect.poll(() => sim(page, (s) => s.story.did('second_shot')), { timeout: 60_000 }).toBe(true); await objective(page, 'time for one thing');
  await use(page, 'door_wheel', 2.4, -88.3, /Wind the door/); await objective(page, 'Get out of the lower level'); expect(await sim(page, (s) => [s.doors.get('door_door_four').isOpen, s.story.decided('water'), s.player.pos.z < -86.5, Math.max(...s.combat.squad.members.map((m: any) => m.pos.z)) < -86.5])).toEqual([false, 'door', true, true]); await eyes(page);
  const level = () => sim(page, (s) => s.water.get('wet0')), a = await level(); await expect.poll(level, { timeout: 60_000 }).toBeGreaterThan(a + 0.03); await saveNow(page); const db = await all(page); expect(db.save.water.wet0).toBeGreaterThan(a);
  await page.reload(); await page.getByRole('button', { name: /^Continue/ }).click({ timeout: 120_000 }); await objective(page, 'Get out of the lower level'); expect(await sim(page, (s) => [s.doors.get('door_door_four').isOpen, s.water.get('wet0')])).toEqual([false, expect.closeTo(Math.max(db.save.water.wet0, 0), 0)]); expect(await level()).toBeGreaterThanOrEqual(db.save.water.wet0 - 0.01);
  await place(page, -21, -54, 0); await objective(page, 'Go up into the open'); await place(page, 0, 7, 0); await objective(page, 'Hear what Sector wants'); expect(errors).toEqual([]);
});

test('Sector calls, the mission ends, and what was carried out is on record', async ({ page, errors }) => {
  await load(page, AT.archive_m3_call); await objective(page, 'Hear what Sector wants'); const o = await sim(page, (s) => { const n = s.people.get('officer'); return [n.x - 1, n.z + 1.2]; }); const said = await use(page, 'officer', o[0], o[1]); expect(said).toMatch(/Sonapani/); const end = page.getByRole('dialog', { name: 'Mission complete' }); await expect(end).toBeVisible({ timeout: 60_000 }); await expect(end).toContainText('THE FORGOTTEN STATION');
  await end.getByRole('button', { name: 'See the campaign' }).click(); const screen = page.getByRole('region', { name: 'Campaign' }); await screen.getByRole('tab', { name: 'Record' }).click(); await expect(screen.getByTestId('evidence-three_warnings')).toBeVisible(); await expect(screen.getByTestId('evidence-true_drawing')).toBeVisible(); expect((await all(page)).save.campaign.evidence).toMatchObject({ three_warnings: 'held', true_drawing: 'held' }); expect(errors).toEqual([]);
});
