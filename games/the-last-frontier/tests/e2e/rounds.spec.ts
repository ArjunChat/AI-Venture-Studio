import { expect, openMenu, test } from './helpers';
import { read } from './mission';

/** One save from every level of the campaign, the valley of the epilogue in both forms included. */
const LEVELS = [read('ghost-signal-0.7.0').m2_survivor, read('forgotten-station-0.8.0').m3_water, read('lines-of-trust-0.9.0').m4_depot, read('point-of-no-return-0.10.0').m5_relay, read('the-last-frontier-0.11.0').m6_facts, read('the-last-frontier-0.11.0').hold_coda, read('the-last-frontier-0.11.0').leave_coda];

/** Each level is compared between its last two visits. The first place is visited a third time, because what all levels share is still arriving during its first visit. */
test('going round the whole campaign twice leaves nothing behind on the graphics card', async ({ page, errors }) => {
  test.setTimeout(480_000); await openMenu(page); const seen: Record<string, number[][]> = {};
  for (const save of [...LEVELS, ...LEVELS, LEVELS[0]]) { const [id, ...n] = await page.evaluate(async (s) => {
    const e = window.__TLF__.engine; await e.start(s.characterId, s); await new Promise((r) => setTimeout(r, 1500)); const { scene, world } = e.internals, r = scene.renderer, back: (() => void)[] = [];
    // everything is drawn once, wherever it is, so the count does not depend on what was in view
    scene.scene.traverse((o: any) => { const { visible, frustumCulled } = o; back.push(() => { o.visible = visible; o.frustumCulled = frustumCulled; }); if (!o.isLight) o.visible = true; o.frustumCulled = false; }); r.render(scene.scene, scene.camera); for (const f of back) f(); scene.scene.traverse((o: any) => { for (const m of [o.material ?? []].flat()) for (const v of Object.values(m)) if ((v as any)?.isTexture && (v as any).image) r.initTexture(v); }); return [world.level.def.id, r.info.memory.geometries, r.info.memory.textures, r.info.programs.length];
  }, save); (seen[id] ??= []).push(n); }
  expect(Object.keys(seen)).toHaveLength(7); console.log(JSON.stringify(seen));
  for (const [id, visits] of Object.entries(seen)) { const [[g, t, p], [geometries, textures, programs]] = visits.slice(-2); expect(Math.abs(geometries - g), `${id}: geometries`).toBeLessThanOrEqual(12); expect(Math.abs(textures - t), `${id}: textures`).toBeLessThanOrEqual(6); expect(programs - p, `${id}: programs`).toBeLessThanOrEqual(8); }
  expect(errors).toEqual([]);
});
