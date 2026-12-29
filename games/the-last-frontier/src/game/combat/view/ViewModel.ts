import * as THREE from 'three';
import type { WeaponId } from '../../../data/combat/weapons';
import { clamp, damp, smoothstep } from '../../../utils/math';
import { ArmRig } from '../../characters/ArmRig';
import { CharacterModel } from '../../characters/CharacterModel';
import type { Customization } from '../../characters/Customization';
import { holdWeapon } from './ArmedBody';
import { handling } from './handling';
import { WeaponModel } from './WeaponModel';

export interface ViewState { weapon: WeaponId | null; raised: number; aim: number; reload: number; dry: boolean; empty: boolean; sprint: number; blocked: number; speed: number; airborne: boolean; lookX: number; lookY: number; /** Player's sway setting. */ sway: number; dt: number }
/** Lens the weapon is drawn for, whatever the player's field of view, and how much closer to the eye it is drawn so it stays out of walls. */
const LENS = 50, NEAR = 0.5;
const E = new THREE.Euler(0, 0, 0, 'YXZ'), q = new THREE.Quaternion(), qa = new THREE.Quaternion(), p = new THREE.Vector3(), pa = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), DOWN = new THREE.Vector3(0, -1, 0), scale = new THREE.Matrix4();

/** First-person arms and weapon. Posed in the eye's own space, then placed in front of the camera. */
export class ViewModel {
  readonly holder = new THREE.Group(); private readonly rig: ArmRig; private readonly weapons = new Map<WeaponId, WeaponModel>(); private shown: WeaponModel | null = null;
  private phase = 0; private bob = 0; private kick = 0; private lagX = 0; private lagY = 0; private run = 0; private wall = 0; private breath = 0; private land = 0; private readonly rest: { o: THREE.Object3D; q: THREE.Quaternion }[] = [];
  private constructor(private readonly arms: CharacterModel) {
    this.rig = new ArmRig(arms); this.holder.matrixAutoUpdate = false; arms.scene.rotation.y = Math.PI; arms.scene.position.set(0, -arms.body.eye, -0.1); this.holder.add(arms.scene); this.holder.visible = false; arms.scene.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = false; });
    for (const [n, o] of arms.bones) if (/(Clavicle|UpperArm|Forearm|Hand|Finger)/.test(n)) this.rest.push({ o, q: o.quaternion.clone() });
  }
  static async load(model: string, outfit: Partial<Customization>, detail: 'low' | 'full') { return new ViewModel(await CharacterModel.loadArms(model, outfit, detail)); }
  private get(id: WeaponId) { let w = this.weapons.get(id); if (!w) { w = new WeaponModel(id, false, false); w.root.matrixAutoUpdate = false; this.weapons.set(id, w); this.holder.add(w.root); } return w; }
  fired() { this.kick = Math.min(1.4, this.kick + 1); this.shown?.fired(); }

  update(cam: THREE.PerspectiveCamera, s: ViewState, visible: boolean) {
    const { dt } = s; this.holder.visible = visible && !!s.weapon && s.raised > 0.02; for (const w of this.weapons.values()) w.root.visible = false; this.kick = damp(this.kick, 0, 13, dt); this.run = damp(this.run, s.sprint, 9, dt); this.wall = damp(this.wall, s.blocked, 10, dt); this.breath += dt;
    this.lagX = damp(this.lagX, clamp(s.lookX * 0.0011, -0.07, 0.07), 9, dt); this.lagY = damp(this.lagY, clamp(s.lookY * 0.0011, -0.05, 0.05), 9, dt); this.phase += Math.min(s.speed, 6) * dt * 1.75; this.bob = damp(this.bob, s.airborne ? 0 : Math.min(1, s.speed / 5), 8, dt); this.land = damp(this.land, s.airborne ? 1 : 0, 7, dt);
    if (!this.holder.visible) return; const w = (this.shown = this.get(s.weapon!)), P = w.points, small = w.id === 'sidearm', aim = smoothstep(0, 1, s.aim), h = handling(P, s.reload, s.dry), calm = 1 - aim * 0.86, sway = s.sway; w.root.visible = true;
    // hip, then the aim, then everything that pulls the weapon away from both
    p.set(small ? 0.09 : 0.115, small ? -0.15 : -0.205, small ? -0.42 : -0.36); E.set(0.02, 0.045, 0); qa.setFromEuler(E);
    pa.set(-P.sight.x, -P.sight.y, -P.sight.z - (small ? 0.42 : w.id === 'marksman' ? 0.09 : 0.2)); q.identity(); p.lerp(pa, aim); qa.slerp(q, aim);
    const side = Math.sin(this.phase) * this.bob, dip = Math.abs(Math.cos(this.phase)) * this.bob; p.x += (side * 0.012 * calm + Math.sin(this.breath * 0.9) * 0.0011 * calm) * sway + this.lagX * 0.5 * calm; p.y += (-dip * 0.014 * calm + Math.sin(this.breath * 1.5) * 0.0013 * calm) * sway - this.lagY * 0.4 * calm + this.land * 0.018 - h.drop * 0.2;
    p.z += this.kick * (small ? 0.022 : w.id === 'marksman' ? 0.05 : 0.022) * (1 - aim * 0.35); const low = Math.max(this.wall, 1 - smoothstep(0, 1, s.raised)), run = this.run * (1 - aim);
    p.y -= low * 0.24 + run * 0.07; p.z += low * 0.05 + run * 0.02; p.x -= run * 0.02; E.set(this.kick * (small ? 0.1 : 0.022) * (1 - aim * 0.6) - low * 0.85 - run * 0.28 + this.lagY * 0.6 * calm + h.pitch * 0.55, run * 0.75 + low * 0.2 + this.lagX * 0.9 * calm, h.roll * 0.8 - this.lagX * 0.7 * calm + side * 0.008 * calm - run * 0.12); q.setFromEuler(E); qa.multiply(q);
    this.holder.matrix.identity(); w.root.matrix.compose(p, qa, one); for (const r of this.rest) r.o.quaternion.copy(r.q); this.holder.updateMatrixWorld(true); holdWeapon(this.rig, w, s, 1, 1, DOWN); w.update(dt, h.mag, h.pull, s.empty && s.reload === 0);
    const k = Math.tan((cam.fov * Math.PI) / 360) / Math.tan(((LENS - aim * 6) * Math.PI) / 360); this.holder.matrix.copy(cam.matrixWorld).multiply(scale.makeScale(k * NEAR, k * NEAR, NEAR)); this.holder.updateMatrixWorld(true);
  }
  muzzle(out: THREE.Vector3) { return this.shown && this.holder.visible ? out.copy(this.shown.points.muzzle).applyMatrix4(this.shown.root.matrixWorld) : null; }
  eject(out: THREE.Vector3) { return this.shown && this.holder.visible ? out.copy(this.shown.points.eject).applyMatrix4(this.shown.root.matrixWorld) : null; }
  dispose() { this.arms.dispose(); this.holder.removeFromParent(); }
}
