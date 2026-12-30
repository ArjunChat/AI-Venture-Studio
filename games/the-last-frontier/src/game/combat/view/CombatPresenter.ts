import * as THREE from 'three';
import { ORDERS, type OrderId } from '../../../data/combat/squad';
import { CREW_LOOKS } from '../../../data/world/crewLooks';
import { useCombat, EMPTY_COMBAT, type Contact, type OptionalView } from '../../../store/combatStore';
import { useGame } from '../../../store/gameStore';
import { clamp, damp, dampAngle, smoothstep, wrapAngle } from '../../../utils/math';
import type { EnemyBrain } from '../../ai/EnemyBrain';
import { audio } from '../../audio/AudioManager';
import { sounds } from '../../audio/SoundBank';
import type { PlayerCamera } from '../../camera/PlayerCamera';
import { CharacterController } from '../../characters/CharacterController';
import type { Simulation } from '../../core/Simulation';
import type { NPCManager } from '../../npcs/NPCManager';
import type { ParticleSystem } from '../../effects/ParticleSystem';
import type { CombatEvent, SurfaceKind, WeaponCue } from '../events';
import type { SoundId } from '../../../data/audio/sounds';
import { ArmedBody, type ArmedState } from './ArmedBody';
import { CombatEffects } from './CombatEffects';
import { wrapFace } from './disguise';
import { STILL, ViewModel, type ViewState } from '../../firstperson/ViewModel';
import { WeaponModel } from './WeaponModel';

interface Foe { brain: EnemyBrain; body: CharacterController; arms: ArmedBody; yaw: number; unwrap: () => void }
export interface PresenterDeps { sim: Simulation; view: PlayerCamera; camera: THREE.PerspectiveCamera; scene: THREE.Scene; body: CharacterController; npcs: NPCManager; soft: ParticleSystem; glow: ParticleSystem; detail: 'low' | 'full' }
const HIT: Record<SurfaceKind, SoundId | null> = { earth: 'hit_earth', stone: 'hit_stone', concrete: 'hit_stone', wood: 'hit_wood', metal: 'hit_metal', cloth: 'hit_cloth', person: 'hit_cloth', none: null };
const CUE: Record<WeaponCue, SoundId | null> = { draw: 'draw', holster: 'holster', dry: 'dry', magOut: 'mag_out', magIn: 'mag_in', action: 'action', reloaded: null, aim: 'aim', blocked: 'blocked' };
const SHOT = { rifle: 'shot_rifle', marksman: 'shot_marksman', sidearm: 'shot_sidearm' } as const;
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), dir = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
let hurtId = 1;

/** Turns the combat rules into pictures and sound: weapons in hands, enemies, effects, cues and the numbers on the HUD. It reads the simulation and never changes it. */
export class CombatPresenter {
  /** Weapons in the player's shadow. */ private readonly shadow: ArmedBody; private readonly squad = new Map<string, ArmedBody>(); private readonly foes: Foe[] = []; private readonly asked = new Set<string>(); private disposed = false; private readonly fx: CombatEffects; private stow = 0; private primary = '';
  private readonly plates: { id: string; mesh: THREE.Mesh; swing: number; v: number }[] = []; private readonly spare = new Map<string, WeaponModel>(); private readonly ring: THREE.Mesh; private ringLeft = 0;
  private readonly seen = new Map<string, { x: number; z: number; now: boolean }>(); private lookIn = 0; private readonly seenAs: ViewState = { ...STILL }; private readonly state: ArmedState = { weapon: null, raised: 0, aim: 0, dir: new THREE.Vector3(), reload: 0, dry: false, empty: false, sprint: 0, flinch: 0 }; private worry = 0; private lookX = 0; private lookY = 0; private hurtShake = 0;
  private constructor(private readonly d: PresenterDeps, readonly hands: ViewModel) {
    this.shadow = new ArmedBody(d.body, true); this.shadow.setGhost(true); this.fx = new CombatEffects(d.soft, d.glow, (at) => sounds.play('case_drop', at)); d.scene.add(this.fx.group, hands.holder);
    const steel = new THREE.MeshStandardMaterial({ color: 0xc9c2ae, roughness: 0.6, metalness: 0.35 }); for (const p of d.sim.combat.plates) { const g = new THREE.CylinderGeometry(p.radius, p.radius, 0.018, 28); g.rotateZ(Math.PI / 2); g.translate(0, -p.radius, 0); const m = new THREE.Mesh(g, steel); m.position.set(p.x, p.y + p.radius, p.z); m.castShadow = m.receiveShadow = true; this.fx.group.add(m); this.plates.push({ id: p.id, mesh: m, swing: 0, v: 0 }); }
    const T = d.sim.terrain; for (const [id, x, up, z] of d.sim.pkg.spares ?? []) { const w = new WeaponModel(id, true); w.root.position.set(x, T.heightAt(x, z) + up, z); w.root.rotation.set(1.42, 0, 0); this.fx.group.add(w.root); this.spare.set(id, w); }
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xdca04c, transparent: true, depthWrite: false, opacity: 0 })); this.ring.visible = false; this.fx.group.add(this.ring);
  }
  static async create(d: PresenterDeps, model: string) { const p = new CombatPresenter(d, await ViewModel.load(model, d.sim.outfit, d.detail)); useCombat.setState(EMPTY_COMBAT); await p.populate(); return p; }

  /** Loads the opponents once the rules have placed them, one group after another. The models are shared with people already in the valley, so this is quick. */
  private async populate() {
    const fresh = this.d.sim.combat.enemies.list.filter((e) => !this.asked.has(e.id)); if (!fresh.length) return; for (const e of fresh) this.asked.add(e.id);
    const made = await Promise.all(fresh.filter((e) => e.state !== 'gone').map(async (brain) => { const look = CREW_LOOKS[brain.id], body = await CharacterController.load(look.model, 'm', look.outfit, { detail: this.d.detail }); body.model.scene.traverse((o) => { if (o.name === 'patch') o.scale.setScalar(0.0001); }); body.ground = this.d.sim.surfaceAt; const arms = new ArmedBody(body, true); arms.carry([brain.gun.def.id]); return { brain, body, arms, yaw: brain.yaw, unwrap: wrapFace(body.model, look.wrap) }; }));
    if (this.disposed) { made.forEach((f) => { f.unwrap(); f.arms.dispose(); f.body.dispose(); }); return; }
    for (const f of made) { f.body.fallTo = f.brain.id.length % 2 ? 1 : -1; this.d.scene.add(f.body.root); this.foes.push(f); }
  }

  /** What it has put into the scene. */ get roots(): THREE.Object3D[] { return [this.fx.group, this.hands.holder, ...this.foes.map((f) => f.body.root)]; }

  // --- after each step of the rules -----------------------------------------
  step() { for (const e of this.d.sim.combat.events) this.on(e); if (this.asked.size < this.d.sim.combat.enemies.list.length) void this.populate(); }
  private armed(id: string) { return this.squad.get(id) ?? this.foes.find((f) => f.brain.id === id)?.arms; }
  private on(e: CombatEvent) {
    const { sim, camera, view } = this.d, V = useCombat.getState();
    switch (e.type) {
      case 'shot': {
        const mine = e.by === 'player', who = mine ? this.hands : this.armed(e.by); who?.fired(); const at = who?.muzzle(a) ?? a.set(e.from.x, e.from.y - 0.1, e.from.z);
        dir.set(e.to.x - at.x, e.to.y - at.y, e.to.z - at.z).normalize(); const scoped = mine && view.throughScope; if (!scoped) this.fx.flash(at, dir, mine ? 0.5 : e.weapon === 'sidearm' ? 0.75 : 1); sounds.play(SHOT[e.weapon], mine ? null : e.from, 1); this.fx.tracer(at, e.to); this.fx.impact(e.to, e.normal, e.surface); const h = HIT[e.surface]; if (h) sounds.play(h, e.to);
        const p = who?.eject(b); if (p && !scoped && camera.position.distanceToSquared(p) < 500) this.fx.eject(p, c.crossVectors(dir, UP).normalize(), sim.surfaceAt(p.x, p.z, sim.player.pos.y), mine ? 0.5 : 1);
        if (!mine) { b.copy(camera.position).sub(a.set(e.from.x, e.from.y, e.from.z)); const along = b.dot(dir); if (sim.combat.enemies.get(e.by) && along > 2 && e.target !== 'player' && a.addScaledVector(dir, along).distanceTo(camera.position) < 1.6) sounds.play('near_miss', a); }
        else if (e.target && sim.combat.enemies.get(e.target)) useCombat.setState({ hit: { at: performance.now(), kind: sim.combat.enemies.get(e.target)!.vitals.down ? 'down' : 'hit' } }); break;
      }
      case 'plate': { const p = this.plates.find((x) => x.id === e.id); if (p) { p.v = 9; sounds.play('plate', p.mesh.position); } useCombat.setState({ hit: { at: performance.now(), kind: 'plate' } }); break; }
      case 'cue': { const s = CUE[e.cue]; if (s) sounds.play(s); break; }
      case 'hurt': if (e.id === 'player') { sounds.play('hurt'); this.hurtShake = Math.min(1, this.hurtShake + 0.6); if (e.from) { const p = sim.player.pos, now = performance.now(); useCombat.setState({ hurts: [...V.hurts.filter((h) => now - h.at < 1500).slice(-3), { id: hurtId++, bearing: Math.atan2(p.x - e.from.x, p.z - e.from.z), at: now }] }); } } break;
      case 'down': { const w = e.id === 'player' ? sim.player.pos : sim.combat.enemies.get(e.id)?.pos ?? sim.combat.squad.get(e.id)?.pos; if (w) sounds.play('fall', w); break; }
      case 'enemy': if (e.state === 'suspicious' && this.worry <= 0) { sounds.play('suspicious'); this.worry = 6; } else if (e.state === 'alert' && e.from !== 'cover') { if (this.worry > -9) sounds.play('detected'); this.worry = 9; } break;
      case 'order': sounds.play(e.ok ? 'order' : 'refused'); break;
      case 'bark': sounds.play('radio'); V.bark(e.speaker, e.text); break;
      case 'notice': useGame.getState().toast(e.kind === 'objective' ? 'objective' : 'info', e.title, e.text); if (e.title === 'Ammunition') audio.interact(); break;
    }
  }
  /** Shows where an order sent people. */
  mark(x: number, z: number) { this.ring.position.set(x, this.d.sim.surfaceAt(x, z, this.d.sim.terrain.heightAt(x, z) + 0.4) + 0.05, z); this.ringLeft = 3.2; }
  look(x: number, y: number) { this.lookX += x; this.lookY += y; }

  // --- each drawn frame -------------------------------------------------------
  /** Runs before anybody is animated. `occupied` puts the player's weapon away: they are talking, reading or have their hands full. */
  before(dt: number, occupied: boolean) {
    const { sim, view, body, npcs } = this.d, k = sim.combat, w = k.arsenal.weapon, p = sim.player, busy = k.contact || k.enemies.awareness > 0.35; this.stow = damp(this.stow, occupied ? 1 : 0, 8, dt); this.worry -= dt;
    const own = k.arsenal.slots.primary.def.id; if (own !== this.primary) { this.primary = own; this.shadow.carry([own, 'sidearm']); for (const [id, m] of this.spare) m.root.visible = id !== own; }
    const cp = Math.cos(p.viewPitch), s = this.state; s.dir.set(-Math.sin(p.viewYaw) * cp, Math.sin(p.viewPitch), -Math.cos(p.viewYaw) * cp); s.weapon = w?.def.id ?? null; s.raised = k.arsenal.raised * (1 - this.stow); s.aim = p.squared && !p.down ? 1 : 0; s.reload = w?.reloading ?? 0; s.dry = w?.dry ?? false; s.empty = w?.empty ?? false; s.sprint = p.move.horizontalSpeed > 3.4 && !p.squared ? 1 : 0; s.flinch = 0;
    this.shadow.set(s); body.down = p.down;
    view.aim = w && !occupied ? k.arsenal.aim : 0; view.zoom = w ? w.def.zoom : 1; view.scoped = w?.def.optic === 'scope';
    for (const m of k.squad.members) {
      let arms = this.squad.get(m.id); const bodyOf = npcs.get(m.id); if (!bodyOf) continue; if (!arms) { this.squad.set(m.id, (arms = new ArmedBody(bodyOf, true))); arms.carry([m.gun.def.id]); }
      const up = busy || k.arsenal.active !== null || m.aiming > 0.2; arms.up = damp(arms.up, up && !m.down ? 1 : 0, 3.2, dt); s.weapon = m.gun.def.id; s.raised = arms.up; s.aim = m.gaze && m.aiming > 0.5 ? 1 : 0; if (m.gaze) this.towards(s.dir, m.pos, m.eye, m.gaze); else s.dir.set(-Math.sin(m.yaw), 0, -Math.cos(m.yaw)); s.reload = m.gun.reloading; s.dry = m.gun.dry; s.empty = m.gun.empty; s.sprint = m.speed > 3 ? 1 : 0; s.flinch = m.flinch; arms.set(s);
    }
  }
  private towards(out: THREE.Vector3, p: { x: number; y: number; z: number }, eye: number, t: { x: number; y: number; z: number }) { out.set(t.x - p.x, t.y - p.y - eye, t.z - p.z).normalize(); }

  render(dt: number, wdt: number, sway: number, lodBias: number) {
    const { sim, view, camera } = this.d, k = sim.combat, w = k.arsenal.weapon, p = sim.player, L = sounds.listener; L.x = camera.position.x; L.y = camera.position.y; L.z = camera.position.z; L.yaw = p.yaw;
    for (const f of this.foes) this.foe(f, wdt, lodBias);
    this.hurtShake = damp(this.hurtShake, 0, 6, dt); if (this.hurtShake > 0.01) { camera.rotateZ(Math.sin(performance.now() * 0.03) * 0.012 * this.hurtShake * sway); }
    camera.updateMatrixWorld(); const v = this.seenAs, cp = Math.cos(p.pitch), speed = p.grounded ? p.move.horizontalSpeed : 0, ahead = w ? sim.physics.reach({ x: p.pos.x, y: p.pos.y + p.eye - 0.08, z: p.pos.z }, { x: -Math.sin(p.yaw) * cp, y: Math.sin(p.pitch), z: -Math.cos(p.yaw) * cp }, 1, p.collider) : 1, turn = wdt > 0 ? 1 / Math.max(wdt * 60, 0.2) : 0;
    v.weapon = w?.def.id ?? null; v.raised = k.arsenal.raised * (1 - this.stow); v.aim = k.arsenal.aim; v.reload = w?.reloading ?? 0; v.dry = w?.dry ?? false; v.empty = w?.empty ?? false; v.inspect = k.arsenal.inspecting;
    v.sprint = p.move.sprinting && speed > 3.6 && !p.squared ? 1 : 0; v.crouch = p.crouched ? 1 : 0; v.blocked = 1 - smoothstep(0.5, 0.8, ahead); v.speed = speed; v.strafe = p.grounded ? p.move.vx * Math.cos(p.yaw) - p.move.vz * Math.sin(p.yaw) : 0; v.gait = p.gait; v.airborne = !p.grounded; v.dip = view.head.dipped; v.lookX = this.lookX * turn; v.lookY = this.lookY * turn; v.sway = sway; v.dt = wdt;
    this.hands.update(camera, v, !p.down && !view.throughScope && !this.hands.raisedGlasses); this.lookX = this.lookY = 0; // the picture through a lens replaces the hands
    this.fx.update(wdt); for (const t of this.plates) if (t.v || t.swing) { t.v += (-t.swing * 90 - t.v * 1.5) * wdt; t.swing += t.v * wdt; if (Math.abs(t.v) + Math.abs(t.swing) < 0.01) t.v = t.swing = 0; t.mesh.rotation.z = t.swing; }
    this.ringLeft -= wdt; this.ring.visible = this.ringLeft > 0; if (this.ring.visible) { const m = this.ring.material as THREE.MeshBasicMaterial; m.opacity = clamp(this.ringLeft, 0, 1) * 0.85; this.ring.scale.setScalar(1 + Math.sin(this.ringLeft * 5) * 0.06); }
  }
  private foe(f: Foe, dt: number, lodBias: number) {
    const { brain: e, body, arms } = f, cam = this.d.camera.position, d = Math.hypot(cam.x - e.pos.x, cam.y - e.pos.y - 1.2, cam.z - e.pos.z), k = this.d.view; body.root.visible = e.state !== 'gone' && d < 190; if (!body.root.visible || (d > 130 && f.yaw === e.yaw) || dt <= 0) return;
    const zoom = k.scoped ? 1 + (k.zoom - 1) * k.aim : 1, before = f.yaw; f.yaw = dampAngle(f.yaw, e.yaw, 12, dt); body.root.position.set(e.pos.x, e.pos.y, e.pos.z); body.root.rotation.y = f.yaw; body.setDistance(d / zoom, lodBias); body.down = e.state === 'incapacitated';
    const s = this.state, wary = e.state !== 'idle' && e.state !== 'patrol', pistol = e.gun.def.id === 'sidearm'; s.weapon = e.gun.def.id; s.raised = body.down ? 0 : pistol ? (e.engaged ? 1 : 0) : 1; s.aim = e.aiming > 0.5 ? 1 : 0; if (e.known && wary) { this.towards(s.dir, e.pos, e.eye, { x: e.known.x, y: e.known.y + 1.2, z: e.known.z }); if (Math.abs(wrapAngle(Math.atan2(-s.dir.x, -s.dir.z) - e.yaw)) > 0.8) s.dir.set(-Math.sin(e.yaw), 0, -Math.cos(e.yaw)); } else s.dir.set(-Math.sin(e.yaw), 0, -Math.cos(e.yaw)); s.reload = e.gun.reloading; s.dry = e.gun.dry; s.empty = e.gun.empty; s.sprint = e.walk.speed > 3 ? 1 : 0; s.flinch = e.flinch; arms.set(s);
    body.lookAt(e.known && wary && !body.down ? a.set(e.known.x, e.known.y + 1.4, e.known.z) : null); body.update({ state: e.crouching ? 'crouch' : 'idle', speed: e.walk.speed, heading: e.walk.speed > 0.3 ? wrapAngle(Math.atan2(-e.walk.vx, -e.walk.vz) - f.yaw) : 0, turnRate: wrapAngle(f.yaw - before) / dt }, dt);
  }

  // --- numbers for the HUD ------------------------------------------------------
  publish(dt: number) {
    const { sim, camera, view } = this.d, k = sim.combat, w = k.arsenal.weapon, p = sim.player, S = k.arsenal.slots, moving = clamp(p.move.horizontalSpeed / 3.2, 0, 1);
    if ((this.lookIn -= dt) <= 0) { this.lookIn = 0.2; this.observe(); }
    const contacts: Contact[] = []; for (const e of k.enemies.list) { if (!e.active) continue; const s = this.seen.get(e.id), state = e.engaged ? 'hostile' as const : e.awareness > 0.12 ? 'curious' as const : 'calm' as const; if (state === 'calm' && !s) continue; if (state === 'curious' && !s && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) > 60) continue; contacts.push({ id: e.id, x: s?.x ?? e.pos.x, z: s?.z ?? e.pos.z, awareness: e.awareness, state, seen: !!s }); }
    const optional: OptionalView[] = sim.mission.def.optional?.filter((o) => sim.mission.optionalState(o.id) === 'open').map((o) => ({ id: o.id, title: o.title, hint: o.hint, count: o.goal.type === 'plates' ? [sim.mission.plates, o.goal.count] as [number, number] : null, marker: o.marker ?? null })) ?? [];
    const old = useCombat.getState().optional, same = old.length === optional.length && old.every((o, i) => o.id === optional[i].id && o.count?.[0] === optional[i].count?.[0]);
    useCombat.setState({
      weapon: w ? { id: w.def.id, name: w.def.name, category: w.def.category, rounds: w.rounds, magazine: w.def.magazine, reserve: w.reserve, reload: w.reloading } : null, slots: { primary: { name: S.primary.def.name, rounds: S.primary.rounds, reserve: S.primary.reserve }, secondary: { name: S.secondary.def.name, rounds: S.secondary.rounds, reserve: S.secondary.reserve } }, hold: k.hold, aim: k.arsenal.aim, scoped: view.throughScope && !p.down,
      gap: w ? Math.tan((w.spread(k.arsenal.aim, moving, p.crouched) * Math.PI) / 180) / Math.tan((camera.fov * Math.PI) / 360) / 2 : 0.01, contacts, contact: k.contact, down: p.down, order: k.squad.order, ...(same ? {} : { optional }),
      squad: k.squad.members.map((m) => ({ id: m.id, name: m.name, health: m.vitals.fraction, down: m.down, order: m.order, distance: Math.round(Math.hypot(m.pos.x - p.pos.x, m.pos.z - p.pos.z)) })),
    });
  }
  /** Who is in plain view. With somebody trained to observe in the group they stay marked where they were last seen; without, the mark goes as soon as sight is lost. */
  private observe() {
    const k = this.d.sim.combat, p = this.d.sim.player, watch = k.squad.active && k.squad.has('observe'), eyes = [{ x: p.pos.x, y: p.pos.y + p.eye, z: p.pos.z }, ...(watch ? k.squad.members.filter((m) => !m.down).map((m) => ({ x: m.pos.x, y: m.pos.y + m.eye, z: m.pos.z })) : [])];
    for (const e of k.enemies.list) { if (!e.active) { this.seen.delete(e.id); continue; } const to = { x: e.pos.x, y: e.pos.y + e.eye * 0.85, z: e.pos.z }, open = eyes.some((v, i) => Math.hypot(v.x - to.x, v.z - to.z) < 85 && (i > 0 || (to.x - v.x) * -Math.sin(p.yaw) + (to.z - v.z) * -Math.cos(p.yaw) > 0) && k.shots.clear(v, to)); if (open) this.seen.set(e.id, { x: e.pos.x, z: e.pos.z, now: true }); else if (!watch) this.seen.delete(e.id); else { const s = this.seen.get(e.id); if (s) s.now = false; } }
  }
  get stats() { return { ...this.fx.counts, foes: this.foes.length, voices: sounds.voices }; }
  static orderLabel(id: OrderId) { return ORDERS.find((o) => o.id === id)!.label; }
  dispose() { this.disposed = true; for (const f of this.foes) { f.unwrap(); f.arms.dispose(); f.body.dispose(); } for (const s of this.squad.values()) s.dispose(); this.shadow.dispose(); this.hands.dispose(); for (const p of this.plates) p.mesh.geometry.dispose(); (this.plates[0]?.mesh.material as THREE.Material | undefined)?.dispose(); this.ring.geometry.dispose(); (this.ring.material as THREE.Material).dispose(); this.fx.dispose(); useCombat.setState(EMPTY_COMBAT); }
}
