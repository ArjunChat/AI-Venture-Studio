import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, openMenu, place, state, test } from './helpers';

/** Real saves, written by playing: Mission 01 finished in 0.5.0, and Mission 02 as it stands before each of its objectives. */
const read = (n: string) => JSON.parse(readFileSync(new URL(`../fixtures/${n}.json`, import.meta.url), 'utf8')), OLD = read('saves-0.5.0'), AT = read('ghost-signal-0.7.0');
type Db = Record<string, any>;
const put = (page: Page, o: Db) => page.evaluate((o) => new Promise<void>((r) => { const q = indexedDB.open('the-last-frontier', 1); q.onsuccess = () => { const t = q.result.transaction('kv', 'readwrite'); for (const [k, v] of Object.entries(o)) t.objectStore('kv').put(v, k); t.oncomplete = () => { q.result.close(); r(); }; }; }), o);
const all = (page: Page): Promise<Db> => page.evaluate(() => new Promise<any>((r) => { const q = indexedDB.open('the-last-frontier', 1); q.onsuccess = () => { const s = q.result.transaction('kv').objectStore('kv'), k = s.getAllKeys(), v = s.getAll(); v.onsuccess = () => { q.result.close(); r(Object.fromEntries((k.result as string[]).map((x, i) => [x, v.result[i]]))); }; }; }));
const sim = <T,>(page: Page, f: (s: any) => T) => page.evaluate(`(${f.toString()})(window.__TLF__.engine.session.sim)`) as Promise<T>;
const load = async (page: Page, save: unknown) => { await openMenu(page); await put(page, { save }); await page.reload(); await page.getByRole('button', { name: /^Continue/ }).click({ timeout: 120_000 }); await expect(page.getByTestId('hud')).toBeVisible({ timeout: 90_000 }); };
const eyes = async (page: Page) => { const s = await state(page); expect(Math.hypot(s.cam[0] - s.x, s.cam[2] - s.z), 'seen through the eyes').toBeLessThan(0.35); expect(Math.abs(s.cam[1] - s.y - s.eye)).toBeLessThan(0.3); };
/** Stands at a place, looks at somebody or something, and uses it with the real key. Answers by the words of the reply; otherwise the first. */
async function use(page: Page, id: string, x: number, z: number, ...replies: RegExp[]) {
  const aim = () => page.evaluate(([id, x, z]) => { const s = window.__TLF__.engine.session.sim, t = s.interaction.get(id), p = s.player; s.scene.end(); if (Math.hypot(p.pos.x - +x, p.pos.z - +z) > 0.4) p.teleport(+x, +z); p.yaw = p.bodyYaw = Math.atan2(-(t.x - p.pos.x), -(t.z - p.pos.z)); p.pitch = Math.atan2(t.y + (t.height ?? 1) - p.pos.y - p.eye, Math.hypot(t.x - p.pos.x, t.z - p.pos.z)); return s.interaction.current?.id === id; }, [id, x, z] as const);
  await expect.poll(aim, { message: `${id} can be used from ${x},${z}`, timeout: 20_000 }).toBe(true); await expect(page.getByTestId('prompt')).toBeVisible(); await page.keyboard.press('KeyE');
  const d = page.getByTestId('dialogue'), seen: string[] = [], left = [...replies]; await expect(d).toBeVisible();
  for (let i = 0; i < 60 && (await d.isVisible()); i++) { seen.push(await d.innerText()); const n = await d.getByRole('button').count(), said = left.length && n ? d.getByRole('button', { name: left[0] }) : null; if (said && (await said.count())) { left.shift(); await said.first().click(); } else await page.keyboard.press(n ? 'Digit1' : 'KeyE'); await page.waitForTimeout(250); }
  await expect(d).toBeHidden(); expect(left, 'every reply was offered').toHaveLength(0); return seen.join('\n');
}
const objective = (page: Page, text: string) => expect(page.getByTestId('objective')).toContainText(text, { timeout: 20_000 });

test('Mission 01 leads into Kuhasa with everything known, and the road head opens through the player\'s eyes', async ({ page, errors }) => {
  const old = OLD['0.5.0-aditya-finished']; await openMenu(page); await put(page, { save: old }); await page.reload(); await page.getByRole('button', { name: /^Campaign/ }).click({ timeout: 120_000 }); await page.getByRole('button', { name: /^Go on to the next mission/ }).click();
  await expect(page.getByRole('dialog', { name: 'Mission briefing' })).toContainText('GHOST SIGNAL', { timeout: 90_000 }); await page.getByRole('button', { name: 'Begin mission' }).click(); await expect(page.getByTestId('scene')).toBeVisible({ timeout: 20_000 }); await eyes(page);
  await page.keyboard.press('KeyE'); await expect(page.getByTestId('scene')).toBeHidden(); await objective(page, 'Speak with the officer at the road head'); expect(await sim(page, (s) => [s.level.def.id, s.pkg.def.id, s.campaign.finished('m01_silent_valley')])).toEqual(['kuhasa', 'm02_ghost_signal', true]); expect(await sim(page, (s) => Object.fromEntries(s.story.world.decisions))).toMatchObject(old.world.decisions);
  const said = await use(page, 'officer', -56.5, 165); expect(said).toContain('Nandita'); expect(said).not.toMatch(/undefined|\[object/); await objective(page, 'Follow Kestrel\'s trail'); await expect(page.getByTestId('squad')).toBeVisible();
  const db = await all(page); expect(db.before.mission).toMatchObject({ missionId: 'm01_silent_valley', finished: true }); expect(db['start:m02_ghost_signal'].mission.index).toBe(0); expect(db.save.mission.missionId).toBe('m02_ghost_signal');
  await page.keyboard.press('KeyM'); await expect(page.getByTestId('map-player')).toBeVisible(); await page.keyboard.press('KeyM'); await page.reload(); await page.getByRole('button', { name: /^Continue/ }).click({ timeout: 120_000 }); await objective(page, 'Follow Kestrel\'s trail'); expect(errors).toEqual([]);
});

test('the camp is searched, the ghost signal is found, and what was found is kept as evidence', async ({ page, errors }) => {
  await load(page, AT.m2_search); await objective(page, 'Search the camp'); await use(page, 'camp_fire', -41.29, 46.64); await use(page, 'camp_beds', -39.39, 39.78); await use(page, 'camp_batteries', -41.9, 39.56); await use(page, 'camp_aerial', -48.07, 41.35); await objective(page, 'radio'); await use(page, 'camp_radio', -46.4, 42.5);
  expect(await sim(page, (s) => s.mission.current.id)).toBe('m2_judge'); await load(page, AT.m2_tape); await objective(page, 'Play what the recorder holds'); const tape = await use(page, 'relay_recorder', 105.4, 5.7, /Keep it/); expect(tape.length).toBeGreaterThan(200); await objective(page, 'Find Kestrel\'s signaller'); expect(await sim(page, (s) => s.story.decided('sent'))).toBe('held');
  await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Save game' }).click(); await expect(page.getByRole('button', { name: /^Save game/ })).toContainText('Saved'); const db = await all(page); expect(db.save.campaign.evidence.long_tape).toBe('held'); expect(db.save.world.decisions.sent).toBe('held'); expect(errors).toEqual([]);
});

test('the men at the health post notice what they see and hear, and can be talked to', async ({ page, errors }) => {
  await load(page, AT.m2_survivor); const yard = () => sim(page, (s) => s.combat.enemies.list.filter((e: any) => e.group === 'yard' || e.id.startsWith('yard')).map((e: any) => [e.id, e.state, e.awareness, !!e.known])) as Promise<[string, string, number, boolean][]>, t = async (sec: number) => { const at = await sim(page, (s) => s.playSeconds); await page.waitForFunction((x) => window.__TLF__.engine.session.sim.playSeconds > x, at + sec, { timeout: 60_000 }); };
  // behind the pens nobody knows
  expect((await yard()).length).toBeGreaterThanOrEqual(2); await place(page, -63, -114, 0); await t(4); for (const e of await yard()) expect([e[0], e[2] < 0.1, e[3]]).toEqual([e[0], true, false]);
  // with their own sheet in the pocket, a voice from the low wall sends them home; without it they do not believe a word (unit tests)
  await sim(page, (s) => { s.story.learn(['search_sheet']); }); await page.keyboard.down('KeyC'); await use(page, 'yard_wall', -25.6, -78.2, /soldier/); await page.keyboard.up('KeyC'); await page.waitForFunction(() => window.__TLF__.engine.session.sim.story.decided('yard') === 'talked', null, { timeout: 150_000 }); await expect(page.getByTestId('squad')).toBeVisible(); expect(await sim(page, (s) => s.story.did('yard_fought'))).toBe(false); expect(errors).toEqual([]);
});

test('what Sector is told and who learns of the witness last through a reload, the ending and a replay', async ({ page, errors }) => {
  await load(page, AT.m2_report); await use(page, 'clinic_radio', -24.6, -105.1, /guardedly/); await objective(page, 'lookout'); expect(await sim(page, (s) => s.story.decided('briefing'))).toBe('guarded'); await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Save game' }).click(); await expect(page.getByRole('button', { name: /^Save game/ })).toContainText('Saved');
  await page.reload(); await page.getByRole('button', { name: /^Continue/ }).click({ timeout: 120_000 }); await objective(page, 'lookout'); expect(await sim(page, (s) => s.story.decided('briefing'))).toBe('guarded');
  await place(page, -119.6, -58, 1); await objective(page, 'Speak with the man in the lookout'); await use(page, 'dar', -119.9, -57.7, /health post/); await objective(page, 'Watch the headwall'); await use(page, 'hide_glasses', -117.9, -57.6);
  const end = page.getByRole('dialog', { name: 'Mission complete' }); await expect(end).toBeVisible({ timeout: 60_000 }); await expect(end).toContainText('GHOST SIGNAL'); await expect(end.getByTestId('proof')).toBeVisible(); await end.getByRole('button', { name: 'See the campaign' }).click();
  const screen = page.getByRole('region', { name: 'Campaign' }); await expect(screen).toBeVisible(); const kept = await all(page); expect(kept.save.campaign.completed.map((m: any) => m.id)).toEqual(['m01_silent_valley', 'm02_ghost_signal']); expect(kept.save.world.decisions).toMatchObject({ briefing: 'guarded', dar: 'clinic', ...OLD['0.5.0-rohan-finished'].world.decisions });
  // a replay from the start of the mission, with another answer, leaves all of it alone
  await put(page, { 'start:m02_ghost_signal': AT.m2_brief }); await screen.getByRole('button', { name: /GHOST SIGNAL/ }).click(); await screen.getByRole('button', { name: 'Replay this mission' }).click(); await page.getByRole('button', { name: 'Begin replay' }).click({ timeout: 90_000 }); await expect(page.getByTestId('replaying')).toBeVisible();
  await page.evaluate(() => { const s = window.__TLF__.engine.session.sim; s.scene.end(); s.story.apply({ decide: { briefing: 'open', dar: 'sheltered' } }); }); await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Save game' }).click(); await expect(page.getByRole('button', { name: /^Save game/ })).toContainText('Saved'); await page.getByRole('button', { name: 'Leave the replay' }).click(); await expect(screen).toBeVisible();
  const db = await all(page); expect(db.save).toEqual(kept.save); expect(db.replay.world.decisions).toMatchObject({ briefing: 'open', dar: 'sheltered' }); expect(errors).toEqual([]);
});
