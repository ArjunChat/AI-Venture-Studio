import { expect, hold, newGame, openMenu, state, test } from './helpers';

for (const [label, id] of [['Medium', 'medium'], ['Ultra', 'ultra']] as const) test(`${label} preset can be chosen and played`, async ({ page, errors }) => {
  await openMenu(page); await page.getByRole('button', { name: 'Settings' }).click(); const pick = page.getByRole('radio', { name: label, exact: true }); await pick.click(); await expect(pick).toBeChecked();
  await page.getByRole('button', { name: 'Return to menu' }).click(); await page.reload(); await newGame(page, 'Vikram Rawat');
  const a = await state(page); await hold(page, ['KeyW'], 0.6); expect((await state(page)).z).toBeLessThan(a.z - 0.5);
  const lit = await page.evaluate(() => { const e = window.__TLF__.engine, gl = e.sm.renderer.getContext(); e.render(1 / 60, 1); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, b = new Uint8Array(4 * 64), s: number[] = []; for (let y = 1; y < 8; y++) { gl.readPixels(w >> 1, (h * y) >> 3, 64, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); s.push(b.reduce((x, v, i) => (i % 4 === 3 ? x : x + v), 0) / 192); } return s; });
  expect(Math.max(...lit), `${id} is not black`).toBeGreaterThan(40); expect(Math.max(...lit) - Math.min(...lit), `${id} has contrast`).toBeGreaterThan(10); expect(errors).toEqual([]);
});

test('the layout holds on small and wide windows', async ({ page, errors }) => {
  for (const [w, h] of [[1024, 640], [1920, 800]]) { await page.setViewportSize({ width: w, height: h }); await openMenu(page); await page.getByRole('button', { name: /^Character Selection/ }).click(); await expect(page.getByRole('button', { name: /^Select/ })).toBeVisible(); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); }
  expect(errors).toEqual([]);
});
