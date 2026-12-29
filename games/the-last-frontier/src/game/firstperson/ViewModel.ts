import * as THREE from 'three';
import type { WeaponId } from '../../data/combat/weapons';
import { clamp, damp, smoothstep } from '../../utils/math';
import { ArmRig, makeGrip } from '../characters/ArmRig';
import { CharacterModel } from '../characters/CharacterModel';
import type { Customization } from '../characters/Customization';
import { holdWeapon } from '../combat/view/ArmedBody';
import { handling, inspection } from '../combat/view/handling';
import { WeaponModel } from '../combat/view/WeaponModel';
import { closeUp } from './closeUp';
import { atRest, GESTURES, handsInspection, heldPose, makePose, mirror, mixPose, presence, sprintArms, type Gesture, type HandPose, type Held } from './gestures';
import { HeldThings } from './heldThings';

export interface ViewState {
  weapon: WeaponId | null; raised: number; aim: number; reload: number; dry: boolean; empty: boolean; /** Progress of a look over the weapon or the hands. */ inspect: number;
  sprint: number; crouch: number; blocked: number; speed: number; strafe: number; /** Steps taken, shared with the head and the footsteps. */ gait: number; airborne: boolean; /** How far the knees have given after a landing, metres. */ dip: number;
  lookX: number; lookY: number; /** Player's sway setting. */ sway: number; dt: number;
}
export const STILL: ViewState = { weapon: null, raised: 0, aim: 0, reload: 0, dry: false, empty: false, inspect: 0, sprint: 0, crouch: 0, blocked: 0, speed: 0, strafe: 0, gait: 0, airborne: false, dip: 0, lookX: 0, lookY: 0, sway: 1, dt: 0 };
/** Lens the hands are drawn for, whatever the player's field of view, and how much closer to the eye they are drawn. */
const LENS = 50, NEAR = 0.5;
const E = new THREE.Euler(0, 0, 0, 'YXZ'), q = new THREE.Quaternion(), qa = new THREE.Quaternion(), p = new THREE.Vector3(), pa = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), DOWN = new THREE.Vector3(0, -1, 0), scale = new THREE.Matrix4(), IDENT = new THREE.Matrix4();
const SIDES = ['R', 'L'] as const;

/** The player's own arms, sleeves, gloves and weapon. Posed in the eye's own space, then placed in front of the camera. */
export class ViewModel {
  readonly holder = new THREE.Group(); private readonly rig: ArmRig; private readonly weapons = new Map<WeaponId, WeaponModel>(); private shown: WeaponModel | null = null; private readonly things = new HeldThings();
  private bob = 0; private kick = 0; private twist = 0; private lagX = 0; private lagY = 0; private run = 0; private low = 0; private wall = 0; private breath = 0; private air = 0; private lean = 0; private jog = 0; private readonly rest: { o: THREE.Object3D; q: THREE.Quaternion }[] = [];
  private act: { kind: Gesture; t: number } | null = null; private held: Held | null = null; private want: Held | null = null; private hold = 0;
  private readonly hands = { R: makePose(), L: makePose() }; private readonly other: HandPose = makePose(); private readonly grip = makeGrip([0, 0, 0, 0, 0]);
  private constructor(private readonly arms: CharacterModel) {
    this.rig = new ArmRig(arms); this.holder.matrixAutoUpdate = false; arms.scene.rotation.y = Math.PI; arms.scene.position.set(0, -arms.body.eye, -0.1); this.holder.add(arms.scene, this.things.group); this.holder.visible = false; this.prepare();
    for (const [n, o] of arms.bones) if (/(Clavicle|UpperArm|Forearm|Hand|Finger)/.test(n)) this.rest.push({ o, q: o.quaternion.clone() });
  }
  static async load(model: string, outfit: Partial<Customization>, detail: 'low' | 'full') { return new ViewModel(await CharacterModel.loadArms(model, outfit, detail)); }
  /** Changes sleeves and gloves. */
  async dress(outfit: Partial<Customization>) { await this.arms.dress(outfit); this.prepare(); }
  private prepare() { this.arms.materials.forEach(closeUp); this.arms.scene.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = false; }); }
  private get(id: WeaponId) { let w = this.weapons.get(id); if (!w) { w = new WeaponModel(id, false, true); w.root.matrixAutoUpdate = false; this.weapons.set(id, w); this.holder.add(w.root); } return w; }

  fired() { this.kick = Math.min(1.4, this.kick + 1); this.twist = (Math.random() - 0.5) * 2; this.shown?.fired(); }
  gesture(kind: Gesture) { this.act = { kind, t: 0 }; }
  /** Takes something in hand, or puts it away. */
  take(h: Held | null) { this.want = h; }
  /** The binoculars are at the eyes. */
  get raisedGlasses() { return this.held === 'glasses' && this.hold > 0.93; }
  get busy() { return this.act !== null || this.held !== null; }
  get gesturing() { return this.act?.kind ?? null; }

  update(cam: THREE.PerspectiveCamera, s: ViewState, visible: boolean) {
    const { dt } = s; for (const w of this.weapons.values()) w.root.visible = false; this.kick = damp(this.kick, 0, 13, dt); this.run = damp(this.run, s.sprint, 9, dt); this.low = damp(this.low, s.crouch, 8, dt); this.wall = damp(this.wall, s.blocked, 10, dt); this.breath += dt; this.lean = damp(this.lean, clamp(s.strafe / 3, -1, 1), 7, dt);
    this.lagX = damp(this.lagX, clamp(s.lookX * 0.0011, -0.07, 0.07), 9, dt); this.lagY = damp(this.lagY, clamp(s.lookY * 0.0011, -0.05, 0.05), 9, dt); this.bob = damp(this.bob, s.airborne ? 0 : Math.min(1, s.speed / 5), 8, dt); this.air = damp(this.air, s.airborne ? 1 : 0, 7, dt);
    if (this.act && (this.act.t += dt / GESTURES[this.act.kind].time) >= 1) this.act = null;
    if (this.want !== this.held) { this.hold -= dt / 0.3; if (this.hold <= 0) { this.held = this.want; this.hold = 0; } } else if (this.held) this.hold = Math.min(1, this.hold + dt / 0.45);
    const armed = !!s.weapon && s.raised > 0.02 && !this.held, free = !armed && !this.held && s.inspect === 0; this.jog = damp(this.jog, free && s.sprint ? 1 : 0, 6, dt);
    this.holder.visible = visible && (armed || !!this.act || !!this.held || (s.inspect > 0 && !s.weapon) || this.jog > 0.02); this.shown = null; if (!this.holder.visible) return;
    this.holder.matrix.copy(IDENT); for (const r of this.rest) r.o.quaternion.copy(r.q); this.holder.updateMatrixWorld(true);
    const aim = armed ? smoothstep(0, 1, s.aim) : 0; if (armed) this.weapon(s, aim);
    this.free(s, armed); this.things.show(this.held, smoothstep(0, 1, this.hold), this.breath);
    const k = Math.tan((cam.fov * Math.PI) / 360) / Math.tan(((LENS - aim * 6) * Math.PI) / 360); this.holder.matrix.copy(cam.matrixWorld).multiply(scale.makeScale(k * NEAR, k * NEAR, NEAR)); this.holder.updateMatrixWorld(true);
  }
  private weapon(s: ViewState, aim: number) {
    const w = (this.shown = this.get(s.weapon!)), P = w.points, small = w.id === 'sidearm', look = s.inspect > 0 ? inspection(P, s.inspect) : null, h = look?.h ?? handling(P, s.reload, s.dry), calm = 1 - aim * 0.86, sway = s.sway; w.root.visible = true;
    // hip, then the aim, then everything that pulls the weapon away from both
    p.set(small ? 0.09 : 0.115, small ? -0.15 : -0.205, small ? -0.42 : -0.36); E.set(0.02, 0.045, 0); if (this.low > 0.001) { p.x -= this.low * 0.022; p.y += this.low * 0.018; p.z += this.low * 0.02; E.z += this.low * 0.1; } qa.setFromEuler(E); // crouched, the weapon sits closer and canted
    pa.set(-P.sight.x, -P.sight.y, -P.sight.z - (small ? 0.42 : w.id === 'marksman' ? 0.09 : 0.2)); q.identity(); p.lerp(pa, aim); qa.slerp(q, aim);
    const foot = s.gait * Math.PI, side = Math.sin(foot) * this.bob, dip = (Math.cos(foot * 2) * 0.5 + 0.5) * this.bob, steady = 1 - this.low * 0.35;
    p.x += (side * 0.011 * calm + Math.sin(this.breath * 0.9) * 0.0012 * calm) * sway * steady + this.lagX * 0.5 * calm - this.lean * 0.006 * calm; p.y += (-dip * 0.013 * calm + Math.sin(this.breath * 1.5) * 0.0015 * calm) * sway * steady - this.lagY * 0.4 * calm + this.air * 0.018 * calm + s.dip * 0.28 * calm * sway - h.drop * 0.2;
    p.z += this.kick * (small ? 0.022 : w.id === 'marksman' ? 0.05 : 0.022) * (1 - aim * 0.35); const raise = smoothstep(0, 1, s.raised), low = Math.max(this.wall, 1 - raise), run = this.run * (1 - aim), gone = 1 - raise;
    p.y -= low * 0.24 + run * 0.035; p.z += low * 0.05 + run * 0.02 + this.wall * 0.05; p.x += small ? gone * 0.05 : -run * 0.02 - gone * 0.03; // the pistol comes from the hip, the rifle off its sling
    E.set(this.kick * (small ? 0.1 : 0.022) * (1 - aim * 0.6) - low * (small ? 0.85 + gone * 0.25 : 0.85) - run * 0.28 + this.lagY * 0.6 * calm + h.pitch * 0.55, run * 0.75 + low * 0.2 + gone * (small ? -0.35 : 0.25) + this.lagX * 0.9 * calm, h.roll * 0.8 - this.lagX * 0.7 * calm + side * 0.008 * calm - run * 0.12 - this.lean * 0.035 * calm + this.kick * this.twist * 0.012 * (1 - aim * 0.7));
    if (look) { p.x += look.x; p.y += look.y; p.z += look.z; E.x += look.pitch; E.y += look.yaw; E.z += look.roll; }
    q.setFromEuler(E); qa.multiply(q); w.root.matrix.compose(p, qa, one); w.root.updateMatrixWorld(true); holdWeapon(this.rig, w, s, 1, 1, DOWN, h); w.update(s.dt, h.mag, h.pull, s.empty && s.reload === 0);
  }
  /** Hands that are not on the weapon. With a weapon up only the left one is, and only for a gesture. */
  private free(s: ViewState, armed: boolean) {
    const act = this.act, g = act && GESTURES[act.kind], took = act ? presence(act.t) : 0, up = smoothstep(0, 1, this.hold);
    for (const n of SIDES) {
      const side = n === 'R' ? 1 : -1, o = this.hands[n], mine = !!g && (armed ? n === 'L' : this.held ? false : n === 'R' || !!g.both); if (armed && !mine) continue;
      atRest(o); if (!armed) {
        if (this.jog > 0.01) mixPose(o, sprintArms(s.gait, this.other, side), this.jog); if (s.inspect > 0) mixPose(o, handsInspection(s.inspect, this.other, side), presence(s.inspect));
        const h = this.held && heldPose(this.held, this.other, side, this.breath); if (h) mixPose(o, h, up);
      }
      if (mine) { g!.pose(act!.t, this.other); if (armed) this.other.wrist.x += 0.03; mixPose(o, this.other, armed ? 1 : took); }
      o.wrist.y += (Math.sin(this.breath * 1.3 + side) * 0.0016 + s.dip * 0.2) * s.sway; if (side < 0) mirror(o);
      const G = this.grip; G.wrist.copy(o.wrist); G.fingers.copy(o.fingers).normalize(); G.palm.copy(o.palm).normalize(); for (let i = 0; i < 5; i++) (G.curl as number[])[i] = o.curl[i];
      this.rig.reach(n, G, o.elbow.normalize(), armed ? took : 1);
    }
  }
  muzzle(out: THREE.Vector3) { return this.shown && this.holder.visible ? out.copy(this.shown.points.muzzle).applyMatrix4(this.shown.root.matrixWorld) : null; }
  eject(out: THREE.Vector3) { return this.shown && this.holder.visible ? out.copy(this.shown.points.eject).applyMatrix4(this.shown.root.matrixWorld) : null; }
  dispose() { this.arms.dispose(); this.things.dispose(); this.holder.removeFromParent(); }
}
