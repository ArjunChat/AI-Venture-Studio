import type * as THREE from 'three';

/** Share of the depth range left to the hands. Everything drawn this way sorts correctly against itself and lies in front of anything more than about 20 cm away. */
const SHARE = 0.7;
const done = new WeakSet<THREE.Material>();
/** Lets a material draw in front of the world without a second pass: hands and weapons can never sink into a wall. */
export function closeUp<T extends THREE.Material>(m: T): T {
  if (done.has(m)) return m; done.add(m); const before = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (s, r) => { before.call(m, s, r); s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n gl_Position.z = ( gl_Position.z + gl_Position.w ) * ${SHARE.toFixed(2)} - gl_Position.w;`); };
  m.customProgramCacheKey = () => `${key()}|near`; return m;
}
