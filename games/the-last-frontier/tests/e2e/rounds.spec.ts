import { expect, openMenu, test } from './helpers';
import { read } from './mission';

/** One save from every level of the campaign, the valley of the epilogue in both forms included. */
const LEVELS = [read('ghost-signal-0.7.0').m2_survivor, read('forgotten-station-0.8.0').m3_water, read('lines-of-trust-0.9.0').m4_depot, read('point-of-no-return-0.10.0').m5_relay, read('the-last-frontier-0.11.0').m6_facts, read('the-last-frontier-0.11.0').hold_coda, read('the-last-frontier-0.11.0').leave_coda];

test('going round the whole campaign twice leaves nothing behind on the graphics card', async ({ page, errors }) => {
  test.setTimeout(480_000); await openMenu(page); const rounds: Record<string, number[]>[] = [];
  for (let i = 0; i < 2; i++) { const round: Record<string, number[]> = {}; for (const save of LEVELS) { const [id, ...n] = await page.evaluate(async (s) => {
    const e = window.__TLF__.engine; await e.start(s.characterId, s); await new Promise((r) => setTimeout(r, 1500)); const { scene, world } = e.internals, r = scene.renderer; scene.scene.traverse((o: any) => { for (const m of [o.material ?? []].flat()) for (const v of Object.values(m)) if ((v as any)?.isTexture && (v as any).image) r.initTexture(v); }); return [world.level.def.id, r.info.memory.geometries, r.info.memory.textures, r.info.programs.length];
  }, save); round[id] = n; } rounds.push(round); }
  expect(Object.keys(rounds[0])).toHaveLength(7); console.log(JSON.stringify(rounds));
  for (const [id, [geometries, textures, programs]] of Object.entries(rounds[1])) { const [g, t, p] = rounds[0][id]; expect(Math.abs(geometries - g), `${id}: geometries`).toBeLessThanOrEqual(12); expect(Math.abs(textures - t), `${id}: textures`).toBeLessThanOrEqual(6); expect(programs - p, `${id}: programs`).toBeLessThanOrEqual(8); }
  expect(errors).toEqual([]);
});
