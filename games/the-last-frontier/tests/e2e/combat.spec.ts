import { expect, hold, newGame, openMenu, place, test } from './helpers';
import type { Page } from '@playwright/test';

/** Puts the mission at an objective, as if everything before it had been played, so each test starts where its subject begins. */
async function at(page: Page, index: number, places: string[] = []) {
  await page.evaluate(([i, d]) => window.__TLF__.engine.session.sim.mission.restore({ missionId: 'm01_silent_valley', index: i, finished: false }, d), [index, places] as const);
  await page.waitForFunction(() => window.__TLF__.engine.session.sim.combat.squad.active);
}
const fight = (page: Page) => page.evaluate(() => { const e = window.__TLF__.engine, k = e.session.sim.combat, a = k.arsenal, w = a.weapon, p = e.session.sim.player; return { active: a.active as string | null, id: w?.def.id as string | undefined, rounds: w?.rounds as number, reserve: w?.reserve as number, aim: a.aim as number, reloading: w?.reloading as number, plates: e.session.sim.encounter.platesHit as number, health: p.health as number, order: k.squad.order as string, x: p.pos.x as number, z: p.pos.z as number, stats: e.session.combat.stats as Record<string, number>, foes: k.enemies.list.map((f: any) => f.state as string) }; });
/** Puts the crosshair on something the way a player does: look, see where the camera ended up, correct. */
async function face(page: Page, id: string) {
  for (let i = 0; i < 5; i++) { await page.evaluate((id) => { const e = window.__TLF__.engine, s = e.session.sim, p = s.player, t = s.combat.plates.find((x: any) => x.id === id) ?? s.combat.enemies.get(id).pos, y = t.radius ? t.y : t.y + 1.2, c = e.sm.camera.position; p.yaw = p.bodyYaw = Math.atan2(c.x - t.x, c.z - t.z); p.pitch = Math.atan2(y - c.y, Math.hypot(t.x - c.x, t.z - c.z)); }, id); const f = await page.evaluate(() => window.__TLF__.engine.sm.renderer.info.render.frame as number); await page.waitForFunction((f) => window.__TLF__.engine.sm.renderer.info.render.frame > f + 3, f); }
}

test('weapons: safe zone, drawing, aiming, firing, reloading, switching and looking the weapon over', async ({ page, errors }) => {
  await newGame(page, 'Aditya Menon'); await at(page, 4); const status = page.getByTestId('weapon');
  // inside the wire nothing fires
  await place(page, 0, 60, 0); await expect(page.getByTestId('squad')).toContainText('Subedar Vikram Rawat'); await page.keyboard.press('Digit1'); await expect(status).toContainText('Varuna R5'); await page.waitForFunction(() => window.__TLF__.engine.session.sim.combat.arsenal.raised === 1);
  await page.keyboard.down('KeyJ'); await expect(page.getByTestId('hold')).toContainText('safe inside the wire'); await page.keyboard.up('KeyJ'); expect((await fight(page)).rounds).toBe(30);
  // on the range
  await place(page, 13.4, 69, -1.5); await face(page, 'plate_near'); await expect(page.getByTestId('crosshair')).toBeVisible(); await hold(page, ['KeyL'], 0.8); await page.keyboard.down('KeyL'); await page.waitForFunction(() => window.__TLF__.engine.session.sim.combat.arsenal.aim > 0.98); await face(page, 'plate_near'); await hold(page, ['KeyJ'], 0.15); await page.keyboard.up('KeyL');
  const shot = await fight(page); expect(shot.rounds).toBeLessThan(30); expect(shot.plates).toBe(1); await expect(page.getByTestId('optional')).toContainText('1/3');
  // the weapon is in the player's own hands, and looking it over changes nothing about it
  const hands = () => page.evaluate(() => window.__TLF__.engine.session.combat.hands.holder.visible as boolean); expect(await hands()).toBe(true); const before = await fight(page); await page.keyboard.press('KeyV'); await page.waitForFunction(() => window.__TLF__.engine.session.sim.combat.arsenal.inspecting > 0.1); const after = await fight(page); expect([after.id, after.rounds, after.reserve, after.active]).toEqual([before.id, before.rounds, before.reserve, before.active]); expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(0.05);
  await hold(page, ['KeyJ'], 0.5); const fired = await fight(page); expect(fired.rounds, 'pulling the trigger ends the inspection').toBeLessThan(after.rounds); expect(await page.evaluate(() => window.__TLF__.engine.session.sim.combat.arsenal.inspecting)).toBe(0);
  await page.keyboard.press('KeyR'); await expect(page.getByTestId('weapon-status')).toContainText('Reloading'); await page.waitForFunction(() => window.__TLF__.engine.session.sim.combat.arsenal.weapon.rounds === 30); const full = await fight(page); expect(full.reserve).toBe(90 - (30 - fired.rounds));
  await page.keyboard.press('Digit2'); await expect(status).toContainText('Nila P3'); await page.waitForFunction(() => window.__TLF__.engine.session.sim.combat.arsenal.raised === 1); await hold(page, ['KeyJ'], 0.6); expect((await fight(page)).rounds, 'one shot for each pull of the trigger').toBe(13);
  await page.keyboard.press('KeyX'); await expect(status).toContainText('Varuna R5'); await expect(status).toContainText('Nila P3'); expect((await fight(page)).active).toBeNull(); expect(errors).toEqual([]);
});

test('weapon rack: the marksman rifle and its scope', async ({ page, errors }) => {
  await newGame(page, 'Vikram Rawat'); await at(page, 4); await place(page, 11.6, 67, 0); await expect(page.getByTestId('prompt')).toContainText('Weapon Rack'); await page.keyboard.press('KeyE');
  const rack = page.getByRole('dialog', { name: 'Weapon rack' }); await rack.getByRole('button', { name: /Shikhar L2/ }).click(); await expect(rack).toBeHidden(); await expect(page.getByTestId('weapon')).toContainText('Shikhar L2'); await expect(page.getByTestId('rounds')).toHaveText('10');
  await page.keyboard.down('KeyL'); await expect(page.getByTestId('scope')).toBeVisible(); expect(await page.evaluate(() => window.__TLF__.engine.sm.camera.fov)).toBeLessThan(30); await page.keyboard.up('KeyL'); await expect(page.getByTestId('scope')).toBeHidden(); expect((await fight(page)).id).toBe('marksman'); expect(errors).toEqual([]);
});

test('squad: orders from the menu and from keys, following and regrouping', async ({ page, errors }) => {
  await newGame(page, 'Nandita Rao'); await at(page, 4); await place(page, 0, 40, 0); const order = page.getByTestId('squad-order'), gap = () => page.evaluate(() => { const s = window.__TLF__.engine.session.sim, p = s.player.pos; return s.combat.squad.members.map((m: any) => Math.hypot(m.pos.x - p.x, m.pos.z - p.z)) as number[]; });
  await expect.poll(async () => Math.max(...(await gap())), { timeout: 60_000 }).toBeLessThan(9);
  await page.keyboard.press('KeyH'); await expect(order).toHaveText('Hold position'); const spots = () => page.evaluate(() => window.__TLF__.engine.session.sim.combat.squad.members.map((m: any) => [m.pos.x, m.pos.z]) as number[][]); await page.waitForTimeout(800); const held = await spots(); await hold(page, ['KeyW', 'ShiftLeft'], 2.5); const still = await spots(); held.forEach((h, i) => expect(Math.hypot(h[0] - still[i][0], h[1] - still[i][1])).toBeLessThan(1.6));
  await page.keyboard.press('KeyQ'); const menu = page.getByTestId('orders'); await expect(menu).toContainText('Take cover'); await page.keyboard.press('Digit3'); await expect(menu).toBeHidden(); await expect(order, 'regrouping turns into following once everybody has arrived').toHaveText(/Regroup|Follow me/); expect((await fight(page)).active, 'number keys give orders while the menu is open').toBeNull();
  await expect.poll(async () => Math.max(...(await gap())), { timeout: 60_000 }).toBeLessThan(6); await page.keyboard.press('KeyF'); await expect(order).toHaveText('Follow me'); await page.keyboard.press('KeyQ'); await page.keyboard.press('Escape'); await expect(menu).toBeHidden(); await expect(page.getByRole('dialog', { name: 'Paused' })).toBeHidden(); expect(errors).toEqual([]);
});

test('junction: watched, entered quietly and left without a shot', async ({ page, errors }) => {
  await newGame(page, 'Rohan Deshmukh'); await at(page, 5, ['settlement', 'forest', 'outpost']); await place(page, 60, 14, 0); await expect(page.getByTestId('barks')).toContainText(/boots/i, { timeout: 60_000 }); await expect(page.getByTestId('optional')).toContainText('uncharted line');
  await page.waitForFunction(() => window.__TLF__.engine.session.combat.stats.foes === 4); expect((await fight(page)).foes).toEqual(['patrol', 'patrol', 'patrol', 'patrol']);
  // send the guards to the far side of their routes, which patience would do as well, then read the clipboard crouched
  await page.evaluate(() => { const s = window.__TLF__.engine.session.sim; for (const e of s.combat.enemies.list) { e.walk.stop?.(); e.pos.x = 45 + Math.random(); e.pos.z = -62; e.pos.y = s.terrain.heightAt(e.pos.x, e.pos.z); e.yaw = 0.2; } }); await place(page, 60.6, -41, 0); await page.keyboard.down('KeyC'); await expect(page.getByTestId('prompt')).toContainText('Clipboard'); await page.keyboard.press('KeyE'); const d = page.getByTestId('dialogue'); await expect(d).toBeVisible();
  for (let i = 0; i < 14 && (await d.isVisible()); i++) { await page.keyboard.press((await d.getByRole('button').count()) ? 'Digit1' : 'KeyE'); await page.waitForTimeout(300); } await page.keyboard.up('KeyC');
  await page.waitForFunction(() => window.__TLF__.engine.session.sim.encounter.outcome !== null); expect(await page.evaluate(() => window.__TLF__.engine.session.sim.encounter.outcome)).not.toBe('fought'); expect(errors).toEqual([]);
});

test('defeat: no saving in a fight, then back to the checkpoint with everything intact', async ({ page, errors }) => {
  await newGame(page, 'Aditya Menon'); await at(page, 5, ['settlement', 'forest', 'outpost']); await place(page, 58, 6, 0); await page.waitForFunction(() => window.__TLF__.engine.session.sim.encounter.flags.has('junction_noticed')); await page.waitForTimeout(1200);
  await page.keyboard.press('Digit1'); await page.waitForFunction(() => window.__TLF__.engine.session.sim.combat.arsenal.raised === 1); await place(page, 58, -20, 0); await face(page, 'crew_older'); await hold(page, ['KeyJ'], 1.2); await page.waitForFunction(() => window.__TLF__.engine.session.sim.combat.contact); await expect(page.getByTestId('awareness').locator('g').first()).toBeAttached();
  expect(await page.evaluate(() => window.__TLF__.engine.save(true)), 'refuses to save under fire').toBe(false); await page.keyboard.press('Escape'); await expect(page.getByRole('button', { name: /Save game/ })).toBeDisabled(); await page.keyboard.press('Escape');
  await page.evaluate(() => { const s = window.__TLF__.engine.session.sim; s.combat.health.hurt('player', 999, { by: 'crew_older', from: { x: 52, y: s.player.pos.y, z: -37 } }); });
  const lost = page.getByRole('dialog', { name: 'Mission failed' }); await expect(lost).toBeVisible(); await expect(lost).toContainText('Difficulty'); await lost.getByRole('button', { name: 'Restart from checkpoint' }).click(); await expect(lost).toBeHidden({ timeout: 90_000 });
  await page.waitForFunction(() => window.__TLF__.engine.session?.sim.player.down === false); const back = await fight(page); expect(back.health).toBe(100); expect(back.rounds ?? 30).toBe(30); expect(back.foes.every((f: string) => f === 'patrol' || f === 'idle')).toBe(true); await expect(page.getByTestId('objective')).toContainText('Locate the communications building'); expect(errors).toEqual([]);
});

test('settings: difficulty, HUD choices and a changed key take effect in the mission', async ({ page, errors }) => {
  await openMenu(page); await page.getByRole('button', { name: 'Settings' }).click(); await page.getByRole('radio', { name: 'Veteran' }).click(); await page.getByRole('button', { name: /^Change Reload/ }).click(); await page.keyboard.press('KeyU'); await expect(page.getByRole('button', { name: 'Change Reload, now U' })).toBeVisible();
  await page.getByRole('button', { name: /^Change Orders|^Change Order menu/ }).click(); await page.keyboard.press('KeyU'); await expect(page.getByRole('button', { name: 'Change Reload, now Q' })).toBeVisible(); // the two change places
  await newGame(page, 'Aditya Menon'); expect(await page.evaluate(() => window.__TLF__.engine.session.sim.combat.difficulty)).toBe('veteran'); await at(page, 4); await place(page, 13.4, 69, -1.5); await page.keyboard.press('Digit1'); await page.waitForFunction(() => window.__TLF__.engine.session.sim.combat.arsenal.raised === 1); await hold(page, ['KeyJ'], 0.5); await page.keyboard.press('KeyQ'); await expect(page.getByTestId('weapon-status')).toContainText('Reloading'); await page.keyboard.press('KeyU'); await expect(page.getByTestId('orders')).toBeVisible(); expect(errors).toEqual([]);
});

test('HUD: panels stay apart at common desktop sizes, and effects never pile up', async ({ page, errors }) => {
  await newGame(page, 'Nandita Rao'); await at(page, 5, ['settlement', 'forest', 'outpost']); await place(page, 13.4, 69, -1.5); await page.keyboard.press('Digit1'); await page.waitForFunction(() => window.__TLF__.engine.session.sim.combat.arsenal.raised === 1); await expect(page.getByTestId('optional')).toContainText('uncharted line');
  for (const [width, height] of [[1280, 720], [1366, 768], [1920, 1080], [2560, 1080]]) {
    await page.setViewportSize({ width, height }); await page.waitForTimeout(300); const boxes = await Promise.all(['objective', 'optional', 'squad', 'weapon', 'location'].map(async (id) => ({ id, b: (await page.getByTestId(id).boundingBox())! })));
    for (const { id, b } of boxes) expect(b.x >= 0 && b.y >= 0 && b.x + b.width <= width && b.y + b.height <= height, `${id} inside ${width}x${height}`).toBe(true);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const a = boxes[i].b, c = boxes[j].b, apart = a.x + a.width <= c.x + 1 || c.x + c.width <= a.x + 1 || a.y + a.height <= c.y + 1 || c.y + c.height <= a.y + 1; expect(apart, `${boxes[i].id} and ${boxes[j].id} at ${width}x${height}`).toBe(true); }
  }
  await page.keyboard.press('KeyQ'); const menu = await page.getByTestId('orders').boundingBox(); expect(menu!.y).toBeGreaterThan(80); expect(menu!.y + menu!.height).toBeLessThan(1080); await expect(page.getByTestId('weapon')).toBeHidden(); await page.keyboard.press('KeyQ');
  await page.setViewportSize({ width: 960, height: 540 }); const nodes = () => page.evaluate(() => { let n = 0; window.__TLF__.engine.sm.scene.traverse(() => n++); return n; }), first = await nodes();
  await page.evaluate(() => { const w = window.__TLF__.engine.session.sim.combat.arsenal.weapon; w.rounds = 200; }); await hold(page, ['KeyJ'], 8); const s = await fight(page); expect(200 - s.rounds).toBeGreaterThan(60); expect(await nodes()).toBe(first); expect(s.stats.cases).toBeLessThanOrEqual(40); expect(s.stats.voices).toBeLessThanOrEqual(26); expect(errors).toEqual([]);
});
