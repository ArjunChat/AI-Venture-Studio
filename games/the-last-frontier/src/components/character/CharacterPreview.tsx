import { ContactShadows } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import type * as THREE from 'three';
import { CharacterController } from '../../game/characters/CharacterController';
import type { CharacterData } from '../../game/characters/CharacterData';

function Figure({ character, onReady }: { character: CharacterData; onReady(ok: boolean): void }) {
  const group = useRef<THREE.Group>(null), [body, setBody] = useState<CharacterController | null>(null), drag = useRef({ on: false, yaw: Math.PI - 0.3 });
  useEffect(() => {
    let live = true, c: CharacterController | null = null;
    CharacterController.load(character.model, character.gender).then((b) => { if (live) { c = b; setBody(b); onReady(true); } else b.dispose(); }).catch(() => live && onReady(false));
    return () => { live = false; setBody(null); c?.dispose(); };
  }, [character, onReady]);
  useEffect(() => {
    const move = (e: PointerEvent) => { if (drag.current.on) drag.current.yaw += e.movementX * 0.01; }, up = () => { drag.current.on = false; };
    addEventListener('pointermove', move); addEventListener('pointerup', up); return () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
  }, []);
  useFrame((_, dt) => { const d = Math.min(dt, 0.1); body?.play({ idle: 1 }, d); if (group.current) group.current.rotation.y = drag.current.yaw; });
  return <group ref={group} onPointerDown={() => { drag.current.on = true; }}>{body && <primitive object={body.root} />}<mesh position={[0, 0.9, 0]}><cylinderGeometry args={[0.5, 0.5, 1.9]} /><meshBasicMaterial colorWrite={false} depthWrite={false} /></mesh></group>;
}

/** Studio view of a character, built with React Three Fiber. Drag to turn. */
export function CharacterPreview({ character }: { character: CharacterData }) {
  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => setReady(null), [character]);
  return (
    <div className="relative h-full w-full cursor-grab active:cursor-grabbing">
      <Canvas shadows dpr={[1, 1.75]} camera={{ position: [0, 1.12, 3.5], fov: 33 }} gl={{ alpha: true, toneMappingExposure: 1.05 }} onCreated={({ camera }) => camera.lookAt(0, 0.93, 0)}>
        <hemisphereLight args={[0x9fb4cc, 0x3a3128, 0.9]} />
        <directionalLight position={[2.6, 3.2, 2.4]} intensity={3.6} color={0xffd9ac} castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0005} shadow-normalBias={0.02} />
        <directionalLight position={[-3, 2.4, -2.6]} intensity={4} color={0x8fb4e6} />
        <Figure character={character} onReady={setReady} /><ContactShadows position={[0, 0.002, 0]} opacity={0.75} scale={4} blur={2.2} far={1.2} />
      </Canvas>
      {ready !== true && <p role="status" className="absolute inset-0 grid place-items-center text-ash">{ready === false ? 'The character model could not be loaded.' : 'Loading model'}</p>}
    </div>
  );
}
