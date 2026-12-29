import { expect, newGame, test } from './helpers';
import type { Page } from '@playwright/test';

const story = <T,>(page: Page, f: (s: any) => T) => page.evaluate(`(${f.toString()})(window.__TLF__.engine.session.sim)`) as Promise<T>;
/** Steps up to somebody and talks until the conversation ends, picking a reply by its words. Returns everything that was on screen. */
async function talk(page: Page, id: string, reply?: RegExp) {
  await page.evaluate((id) => { const s = window.__TLF__.engine.session.sim, n = s.people.get(id), p = s.player; p.teleport(n.x + 1.5, n.z + 0.7); p.yaw = p.bodyYaw = Math.atan2(1.5, 0.7); p.pitch = 0; }, id);
  await expect(page.getByTestId('prompt')).toBeVisible(); await page.keyboard.press('KeyE'); const d = page.getByTestId('dialogue'), seen: string[] = []; await expect(d).toBeVisible();
  for (let i = 0; i < 24 && (await d.isVisible()); i++) { seen.push(await d.innerText()); const said = reply && d.getByRole('button', { name: reply }); if (said && (await said.count())) await said.first().click(); else await page.keyboard.press((await d.getByRole('button').count()) ? 'Digit1' : 'KeyE'); await page.waitForTimeout(350); }
  await expect(d).toBeHidden(); return seen.join('\n');
}
const notes = async (page: Page) => { await page.keyboard.press('Escape'); await page.getByRole('tab', { name: 'Field notes' }).click(); return page.getByTestId('notes'); };

test('what is found reaches the notes and the duty officer, changes what people say, and is still there after loading', async ({ page, errors }) => {
  await newGame(page, 'Aditya Menon'); await story(page, (s) => { s.mission.restore({ missionId: 'm01_silent_valley', index: 4, finished: false }, ['fob']); });
  await expect(page.getByTestId('squad')).toBeVisible(); const [bar, lines] = await Promise.all(['squad', 'barks'].map((id) => page.getByTestId(id).evaluate((e) => { const r = e.getBoundingClientRect(); return [r.left, r.right]; }))); expect(lines[0], 'spoken lines stay clear of the squad').toBeGreaterThanOrEqual(bar[1]); const before = await talk(page, 'signaller'); expect(before).toContain('Stanzin Wangdus');
  await story(page, (s) => { s.story.learn(['calendar', 'spliced_line']); }); await expect(page.getByTestId('optional')).toContainText('Report what you have found');
  const n = await notes(page); await expect(n).toContainText('Task force'); await expect(n.getByRole('listitem')).toHaveCount(await story(page, (s) => s.story.notes().length)); await expect(n.getByTestId(/^standing-/)).toHaveCount(3); await page.getByRole('button', { name: 'Resume' }).click();
  expect(await talk(page, 'officer', /report/i)).toContain('Our convoys, our head counts'); expect(await story(page, (s) => s.story.unreported().length)).toBe(0); await expect(page.getByTestId('optional')).not.toContainText('Report what you have found');
  await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Save game' }).click(); await expect(page.getByRole('button', { name: /^Save game/ })).toContainText('Saved'); const kept = await story(page, (s) => JSON.stringify([...s.story.world.intel]));
  await page.reload(); await page.getByRole('button', { name: /^Continue/ }).click({ timeout: 90_000 }); await expect(page.getByTestId('objective')).toBeVisible({ timeout: 90_000 }); expect(await story(page, (s) => JSON.stringify([...s.story.world.intel]))).toBe(kept); expect(await story(page, (s) => s.story.world.topics.has('told_calendar'))).toBe(true); expect(errors).toEqual([]);
});

test('residents move about, take cover at a shot, and the view never leaves the player\'s eyes', async ({ page, errors }) => {
  await newGame(page, 'Vikram Rawat'); const at = () => story(page, (s) => Object.fromEntries([...s.people].map(([k, p]: any) => [k, [p.x, p.z, p.mood, p.low]]))) as Promise<Record<string, any>>; const a = await at();
  const t = await story(page, (s) => s.playSeconds); await page.waitForFunction((t) => window.__TLF__.engine.session.sim.playSeconds > t + 32, t); const b = await at(); expect(Object.keys(a).filter((k) => Math.hypot(a[k][0] - b[k][0], a[k][1] - b[k][1]) > 0.5).length).toBeGreaterThan(1);
  await story(page, (s) => { s.people.get('sentry').hear({ x: 0, z: 140 }, true); }); await page.waitForFunction(() => window.__TLF__.engine.session.sim.people.get('sentry').low, null, { timeout: 60_000 }); expect((await at()).sentry[2]).toBe('danger');
  const off = await page.evaluate(() => { const e = window.__TLF__.engine, p = e.session.sim.player, c = e.sm.camera.position; return Math.hypot(c.x - p.pos.x, c.z - p.pos.z); }); expect(off).toBeLessThan(0.35); expect(errors).toEqual([]);
});
