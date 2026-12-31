import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, openMenu, state } from './helpers';

export const read = (n: string) => JSON.parse(readFileSync(new URL(`../fixtures/${n}.json`, import.meta.url), 'utf8'));
export type Db = Record<string, any>;
export const put = (page: Page, o: Db) => page.evaluate((o) => new Promise<void>((r) => { const q = indexedDB.open('the-last-frontier', 1); q.onsuccess = () => { const t = q.result.transaction('kv', 'readwrite'); for (const [k, v] of Object.entries(o)) t.objectStore('kv').put(v, k); t.oncomplete = () => { q.result.close(); r(); }; }; }), o);
export const all = (page: Page): Promise<Db> => page.evaluate(() => new Promise<any>((r) => { const q = indexedDB.open('the-last-frontier', 1); q.onsuccess = () => { const s = q.result.transaction('kv').objectStore('kv'), k = s.getAllKeys(), v = s.getAll(); v.onsuccess = () => { q.result.close(); r(Object.fromEntries((k.result as string[]).map((x, i) => [x, v.result[i]]))); }; }; }));
export const sim = <T,>(page: Page, f: (s: any) => T) => page.evaluate(`(${f.toString()})(window.__TLF__.engine.session.sim)`) as Promise<T>;
export const load = async (page: Page, save: unknown) => { await openMenu(page); await put(page, { save }); await page.reload(); await page.getByRole('button', { name: /^Continue/ }).click({ timeout: 120_000 }); await expect(page.getByTestId('hud')).toBeVisible({ timeout: 90_000 }); };
export const eyes = async (page: Page) => { const s = await state(page); expect(Math.hypot(s.cam[0] - s.x, s.cam[2] - s.z), 'seen through the eyes').toBeLessThan(0.35); expect(Math.abs(s.cam[1] - s.y - s.eye)).toBeLessThan(0.3); };
/** Stands at a place, looks at somebody or something, and presses the real key. */
export async function press(page: Page, id: string, x: number, z: number) {
  const aim = () => page.evaluate(([id, x, z]) => { const s = window.__TLF__.engine.session.sim, t = s.interaction.get(id), p = s.player; s.scene.end(); if (Math.hypot(p.pos.x - +x, p.pos.z - +z) > 0.4) p.teleport(+x, +z); p.yaw = p.bodyYaw = Math.atan2(-(t.x - p.pos.x), -(t.z - p.pos.z)); p.pitch = Math.atan2(t.y + (t.height ?? 1) - p.pos.y - p.eye, Math.hypot(t.x - p.pos.x, t.z - p.pos.z)); return s.interaction.current?.id === id; }, [id, x, z] as const);
  await expect.poll(aim, { message: `${id} can be used from ${x},${z}`, timeout: 20_000 }).toBe(true); await expect(page.getByTestId('prompt')).toBeVisible(); await page.keyboard.press('KeyE');
}
/** The same, and hears it out. Answers by the words of the reply; otherwise the first. */
export async function use(page: Page, id: string, x: number, z: number, ...replies: RegExp[]) {
  await press(page, id, x, z);
  const d = page.getByTestId('dialogue'), seen: string[] = [], left = [...replies]; await expect(d).toBeVisible();
  for (let i = 0; i < 60 && (await d.isVisible()); i++) { seen.push(await d.innerText()); const n = await d.getByRole('button').count(), said = left.length && n ? d.getByRole('button', { name: left[0] }) : null; if (said && (await said.count())) { left.shift(); await said.first().click(); } else await page.keyboard.press(n ? 'Digit1' : 'KeyE'); await page.waitForTimeout(250); }
  await expect(d).toBeHidden(); expect(left, 'every reply was offered').toHaveLength(0); return seen.join('\n');
}
export const objective = (page: Page, text: string) => expect(page.getByTestId('objective')).toContainText(text, { timeout: 20_000 });
/** Saves by hand, as a player would. */
export const saveNow = async (page: Page) => { await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Save game' }).click(); await expect(page.getByRole('button', { name: /^Save game/ })).toContainText('Saved'); };
