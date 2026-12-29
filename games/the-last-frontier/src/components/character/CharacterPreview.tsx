import { ContactShadows } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { HABITS } from '../../data/world/npcs';
import { loadHDR } from '../../game/core/assets';
import { CharacterController } from '../../game/characters/CharacterController';
import type { CharacterData } from '../../game/characters/CharacterData';
import type { Customization } from '../../game/characters/Customization';
import type { Expression } from '../../game/characters/FaceController';
import { INSPECT } from '../../game/combat/Arsenal';
import { STILL, ViewModel, type ViewState } from '../../game/firstperson/ViewModel';
import type { WeaponId } from '../../data/combat/weapons';
import { damp } from '../../utils/math';

export type PreviewMotion = 'stand' | 'walk' | 'run' | 'crouch';
export type PreviewView = 'full' | 'kit' | 'face' | 'hands';
export interface PreviewState { motion: PreviewMotion; view: PreviewView; expression: Expression; /** What the hands hold in the first-person view. */ item: WeaponId | 'none' }
const VIEW: Record<Exclude<PreviewView, 'hands'>, { y: number; d: number }> = { full: { y: 0.92, d: 3.75 }, kit: { y: 1.2, d: 2.05 }, face: { y: 1.62, d: 0.92 } };

const AWAY = new THREE.Matrix4();

function Studio() {
  const { gl, scene } = useThree();
  useEffect(() => {
    let live = true, env: THREE.Texture | null = null;
    void loadHDR('klippad_sunrise_1_1k.hdr').then((t) => { if (!live) { t.dispose(); return; } const p = new THREE.PMREMGenerator(gl); t.mapping = THREE.EquirectangularReflectionMapping; env = p.fromEquirectangular(t).texture; scene.environment = env; scene.environmentIntensity = 0.42; t.dispose(); p.dispose(); }).catch(() => { /* the lights alone still work */ });
    return () => { live = false; scene.environment = null; env?.dispose(); };
  }, [gl, scene]);
  return null;
}

function Figure({ character, outfit, state, onReady }: { character: CharacterData; outfit: Customization; state: PreviewState; onReady(ok: boolean): void }) {
  const group = useRef<THREE.Group>(null), [body, setBody] = useState<CharacterController | null>(null), idle = useRef(5), eyeH = useRef(1.66), speed = useRef(0), first = useRef(outfit);
  const drag = useRef({ on: false, yaw: Math.PI - 0.42, vel: 0, tilt: 0.02 }), { camera, gl } = useThree(), cam = useRef({ y: VIEW.full.y, d: VIEW.full.d });
  first.current = outfit;
  useEffect(() => {
    let live = true, c: CharacterController | null = null;
    CharacterController.load(character.model, character.gender, first.current, { emotes: true }).then((b) => { if (!live) { b.dispose(); return; } c = b; eyeH.current = b.model.body.eye; b.root.name = 'preview'; setBody(b); onReady(true); }).catch((e) => { console.error(e); if (live) onReady(false); });
    return () => { live = false; setBody(null); c?.dispose(); };
  }, [character, onReady]);
  useEffect(() => { void body?.dress(outfit); }, [body, outfit]);
  useEffect(() => {
    const el = gl.domElement, down = (e: PointerEvent) => { drag.current.on = true; el.setPointerCapture(e.pointerId); }, up = () => { drag.current.on = false; };
    const move = (e: PointerEvent) => { const d = drag.current; if (!d.on) return; d.vel = e.movementX * 0.009; d.yaw += d.vel; d.tilt = Math.min(0.5, Math.max(-0.12, d.tilt + e.movementY * 0.003)); };
    const key = (e: KeyboardEvent) => { const k = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (k && document.activeElement?.id === 'preview-stage') { e.preventDefault(); drag.current.yaw += k * 0.26; } };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('keydown', key);
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('keydown', key); };
  }, [gl]);
  const target = useRef(new THREE.Vector3());
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.1), d = drag.current, v = VIEW[state.view === 'hands' ? 'kit' : state.view], c = cam.current; if (!d.on) { d.yaw += d.vel; d.vel *= Math.exp(-5 * dt); }
    const y = state.view === 'face' ? eyeH.current - 0.03 : v.y * (eyeH.current / 1.67); c.y = damp(c.y, y, 6, dt); c.d = damp(c.d, v.d, 6, dt);
    camera.position.set(0, c.y + Math.sin(d.tilt) * c.d, Math.cos(d.tilt) * c.d); camera.lookAt(0, c.y, 0);
    if (group.current) { group.current.rotation.y = d.yaw; group.current.visible = state.view !== 'hands'; }
    if (!body || state.view === 'hands') return;
    const g = body.animation.gaits, want = state.motion === 'walk' ? g.walk.speed : state.motion === 'run' ? g.run.speed : 0; speed.current = damp(speed.current, want, 5, dt);
    if (state.motion === 'stand' && state.view !== 'face' && (idle.current -= dt) < 0) { const set = HABITS[character.id]; idle.current = 11 + Math.random() * 6; body.animation.gesture(set[Math.floor(Math.random() * set.length)]); }
    body.face.set(state.expression); body.lookAt(want === 0 && !body.animation.gesturing ? target.current.copy(camera.position) : null, 0.7); body.update({ state: state.motion === 'crouch' ? 'crouch' : 'idle', speed: speed.current }, dt);
  });
  return <group ref={group}>{body && <primitive object={body.root} />}</group>;
}

/** What the player will see of this person during play: their own sleeves, gloves and equipment, looked over again and again. */
function Hands({ character, outfit, item }: { character: CharacterData; outfit: Customization; item: PreviewState['item'] }) {
  const { scene } = useThree(), [view, setView] = useState<ViewModel | null>(null), first = useRef(outfit), s = useRef<ViewState>({ ...STILL }), t = useRef(0); first.current = outfit;
  useEffect(() => { let live = true, made: ViewModel | null = null; void ViewModel.load(character.model, first.current, 'full').then((v) => { if (!live) { v.dispose(); return; } made = v; scene.add(v.holder); setView(v); }).catch((e) => console.error(e)); return () => { live = false; setView(null); made?.dispose(); }; }, [character, scene]);
  useEffect(() => { void view?.dress(outfit); }, [view, outfit]);
  useEffect(() => { t.current = item === 'none' ? -Math.PI / 2 : -0.35; s.current.raised = 0; }, [item, view]);
  useFrame((st, raw) => {
    if (!view) return; const dt = Math.min(raw, 0.1), v = s.current, none = item === 'none', long = none ? 1.1 : INSPECT.weapon; t.current += dt / long; if (!none && t.current > 1) t.current = -0.35;
    v.dt = dt; v.weapon = none ? null : item; v.raised = Math.min(1, v.raised + dt * 2.2); v.inspect = none ? 0.5 + Math.sin(t.current) * 0.26 : Math.max(0, t.current); st.camera.updateMatrixWorld(); view.update(st.camera as THREE.PerspectiveCamera, v, true);
    view.holder.matrix.multiply(AWAY.makeTranslation(none ? 0 : -0.07, none ? 0.03 : 0.045, none ? -0.09 : -0.16)); view.holder.updateMatrixWorld(true); // the stage is narrower than the screen
  });
  return null;
}

/** Studio view of a character. Drag, or focus it and use the arrow keys, to turn. Nothing here reads or writes the mission. */
export function CharacterPreview({ character, outfit, state }: { character: CharacterData; outfit: Customization; state: PreviewState }) {
  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => setReady(null), [character]);
  return (
    <div id="preview-stage" tabIndex={0} role="img" aria-label={`${character.name}, turn with the left and right arrow keys`} data-ready={ready === true} className="relative h-full w-full cursor-grab active:cursor-grabbing">
      <Canvas shadows dpr={[1, 1.75]} camera={{ position: [0, 1.1, 3.75], fov: 32, near: 0.05 }} gl={{ alpha: true, toneMappingExposure: 1.02 }}>
        <Studio /><hemisphereLight args={[0x9fb4cc, 0x3a3128, 0.35]} />
        <directionalLight position={[2.4, 3.1, 2.6]} intensity={3.3} color={0xffdfb8} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0003} shadow-normalBias={0.012} shadow-camera-left={-1.3} shadow-camera-right={1.3} shadow-camera-top={2.2} shadow-camera-bottom={-1.2} shadow-radius={3} />
        <directionalLight position={[-3, 2.6, -2.4]} intensity={3.2} color={0x8fb4e6} /><directionalLight position={[-2.6, 1.2, 2.2]} intensity={state.view === 'hands' ? 1.5 : 0.45} color={0xbfd0e4} />
        <Figure character={character} outfit={outfit} state={state} onReady={setReady} />{state.view === 'hands' ? <Hands character={character} outfit={outfit} item={state.item} /> : <ContactShadows position={[0, 0.002, 0]} opacity={0.7} scale={4} blur={2.2} far={1.2} />}
      </Canvas>
      {ready !== true && <p role="status" className="absolute inset-0 grid place-items-center text-ash">{ready === false ? 'The character model could not be loaded.' : 'Loading model'}</p>}
    </div>
  );
}
