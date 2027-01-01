import * as THREE from 'three';
import { halved, loadAssetTexture } from '../core/assets';
import type { Customization } from './Customization';

const lin = (hex: number) => new THREE.Color(hex);
const UNIFORM: Record<string, { camo?: string; tint: number; web: number; wool: number }> = {
  highland: { camo: 'camo_highland', tint: 0xffffff, web: 0x6f6547, wool: 0x5b6042 }, forest: { camo: 'camo_forest', tint: 0xffffff, web: 0x4d5238, wool: 0x3f4a35 },
  arid: { camo: 'camo_arid', tint: 0xffffff, web: 0x8d7a57, wool: 0x86724f }, slate: { camo: 'camo_slate', tint: 0xffffff, web: 0x4b5152, wool: 0x474d52 },
  night: { tint: 0x33383d, web: 0x24282b, wool: 0x272b2f },
  olive: { tint: 0x5e6040, web: 0x5f5a3f, wool: 0x4a4f36 }, homespun: { tint: 0x8a7a63, web: 0x4a3b2c, wool: 0x6b4038 },
  maroon: { tint: 0x5c3134, web: 0x3d2a26, wool: 0x8a6236 }, umber: { tint: 0x64503c, web: 0x3b2f25, wool: 0x4e5a52 }, sickroom: { tint: 0x8d8f86, web: 0x5a5a50, wool: 0xd2ccbc },
};
const BOOTS: Record<string, number> = { brown: 0x5a3b26, black: 0x26231f, tan: 0x9a774d };
/** The part UVs follow the glTF convention (v grows downwards). */
const tex = async (n: string, srgb = false) => { const t = await loadAssetTexture(`characters/shared/${n}.webp`, srgb); if (t.flipY) { t.flipY = false; t.needsUpdate = true; } return t; };

/** Light that has scattered through skin arrives past the terminator, reddest last. A shading approximation, not a diffusion profile. */
const SKIN_LIGHTS = () => THREE.ShaderChunk.lights_physical_pars_fragment.replace('vec3 irradiance = dotNL * directLight.color;',
  'float wrapNL = dot( geometryNormal, directLight.direction ); vec3 irradiance = mix( vec3( dotNL ), smoothstep( vec3( -0.34, -0.14, -0.09 ), vec3( 1.0 ), vec3( wrapNL ) ) * vec3( 1.02, 0.97, 0.96 ), 0.72 ) * directLight.color;')
  .replace('+= irradiance * specularBRDF', '+= dotNL * directLight.color * specularBRDF'); // highlights keep the hard terminator: they diverge past it

const CLOTH_PARS = /* glsl */ `uniform sampler2D tCamo, tWeave, tDirt; uniform vec3 uTint, uWeb, uWool, uBoot; uniform float uCamo; float gRough = 0.9; float gMetal = 0.0;\n#include <common>`;

export interface MaterialSet { of(part: string): THREE.Material; all: THREE.Material[] }

/** Builds the materials of one person. Textures are shared between everyone; only colours differ. */
export async function createMaterials(skin: THREE.MeshStandardMaterial, brow: string, lash: string, hairMap: string, grey: number, outfit: Partial<Customization>, detail: 'low' | 'full'): Promise<MaterialSet> {
  const u = UNIFORM[outfit.uniform ?? 'highland'] ?? UNIFORM.highland;
  const [camo, weave, dirt, shade, uNormal, strands, eye, teeth, browT, lashT, hairT, bootT, patchT] = await Promise.all([
    tex(u.camo ?? 'camo_highland', true), tex('weave'), tex('dirt'), tex('uniform_shade'), tex('uniform_n'), tex('strands', true), tex('eye', true), tex('teeth', true), tex(`brow_${brow}`, true), tex(`lash_${lash}`, true), tex(`hair_${hairMap}`, true), tex('boots', true), tex('patch', true)]);
  const all: THREE.Material[] = [], keep = <T extends THREE.Material>(m: T) => { all.push(m); return m; };
  const cloth = { tCamo: { value: camo }, tWeave: { value: weave }, tDirt: { value: dirt }, uTint: { value: lin(u.tint) }, uWeb: { value: lin(u.web) }, uWool: { value: lin(u.wool) }, uCamo: { value: u.camo ? 1 : 0 }, uBoot: { value: lin(BOOTS[outfit.boots ?? 'brown'] ?? BOOTS.brown) } };

  const head = keep(skin.clone()); head.roughness = 0.56; head.metalness = 0; head.envMapIntensity = 0.75; head.normalScale.set(0.75, 0.75); if (detail === 'low') { if (head.map) head.map = halved(head.map); if (head.normalMap) head.normalMap = halved(head.normalMap); }
  head.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', SKIN_LIGHTS());
    // oily centre of the face, drier cheeks: derived from the normal map's relief and the albedo
    s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness + ( 0.5 - dot( diffuseColor.rgb, vec3( 0.333 ) ) ) * 0.16;');
  };
  head.customProgramCacheKey = () => 'tlf-skin';

  const uniform = keep(new THREE.MeshStandardMaterial({ map: shade, normalMap: uNormal, roughness: 0.92, envMapIntensity: 0.8, side: THREE.DoubleSide })); uniform.normalScale.set(1.25, 1.25);
  uniform.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, cloth);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', CLOTH_PARS)
      .replace('#include <map_fragment>', `vec3 wv = texture2D( tWeave, vMapUv * 46.0 ).rgb; float fold = texture2D( map, vMapUv ).r, soil = texture2D( tDirt, vMapUv * 2.7 ).r;
        vec3 base = mix( uTint, texture2D( tCamo, vMapUv * 3.1 ).rgb * uTint, uCamo );
        base = mix( base, vec3( dot( base, vec3( 0.333 ) ) ) * vec3( 1.12, 1.0, 0.82 ), smoothstep( 0.5, 0.78, soil ) * 0.42 ); // sun-faded, dusty patches
        diffuseColor.rgb = base * ( 0.32 + fold * 0.98 ) * ( 0.8 + wv.b * 0.26 );`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n normal = normalize( normal + tbn * vec3( ( wv.xy - 0.5 ) * 0.42, 0.0 ) );`);
  };
  uniform.customProgramCacheKey = () => 'tlf-uniform';

  const gear = keep(new THREE.MeshStandardMaterial({ map: weave, vertexColors: true, roughness: 0.9, envMapIntensity: 0.8, side: THREE.DoubleSide }));
  gear.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, cloth);
    // vertex colour: r = baked occlusion, g = surface kind, b = shade; uv is metres / 4 + 0.5
    s.fragmentShader = s.fragmentShader.replace('#include <common>', CLOTH_PARS)
      .replace('#include <map_fragment>', `vec2 muv = ( vMapUv - 0.5 ) * 4.0; float kind = vColor.g * 4.0; vec3 wv = texture2D( tWeave, muv * 17.0 ).rgb; float soil = texture2D( tDirt, muv * 3.3 ).r;
        vec3 web = uWeb * ( 0.42 + wv.b * 0.78 ), cam = mix( uTint, texture2D( tCamo, muv * 2.3 ).rgb * uTint, uCamo ) * ( 0.8 + wv.b * 0.26 ), wool = uWool * ( 0.55 + wv.b * 0.6 );
        vec3 col = web * vColor.b * 2.0; float hard = 0.0;
        if ( kind > 3.5 ) col = wool * vColor.b * 2.0; else if ( kind > 2.5 ) { col = vec3( 0.32 ) * vColor.b * 2.0; gRough = 0.42; gMetal = 0.85; hard = 1.0; } else if ( kind > 1.75 ) { col = vec3( 0.075, 0.072, 0.066 ) * ( 0.6 + vColor.b * 1.4 ) * ( 0.85 + soil * 0.4 ); gRough = 0.6 + soil * 0.2; hard = 1.0; } else if ( kind > 1.25 ) { col = uBoot * vColor.b * 1.5 * ( 0.75 + soil * 0.5 ); gRough = 0.66; } else if ( kind > 0.5 ) col = cam * ( 0.55 + vColor.b * 0.9 );
        col = mix( col, vec3( dot( col, vec3( 0.4 ) ) ) * vec3( 1.25, 1.08, 0.86 ), smoothstep( 0.52, 0.8, soil ) * 0.4 * ( 1.0 - hard * 0.4 ) );
        diffuseColor.rgb = col * mix( 0.38, 1.0, vColor.r );`)
      .replace('#include <color_fragment>', '')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;')
      .replace('#include <normal_fragment_maps>', `if ( hard < 0.5 ) { vec3 q0 = dFdx( vViewPosition ), q1 = dFdy( vViewPosition ); vec2 st0 = dFdx( vMapUv ), st1 = dFdy( vMapUv ); vec3 T = ( q0 * st1.t - q1 * st0.t ), B = ( q1 * st0.s - q0 * st1.s ); float inv = 1.0 / max( max( dot( T, T ), dot( B, B ) ), 1e-20 ); T *= sqrt( inv ); B *= sqrt( inv ); normal = normalize( normal - ( T * ( wv.x - 0.5 ) + B * ( wv.y - 0.5 ) ) * 0.75 ); }`);
  };
  gear.customProgramCacheKey = () => 'tlf-gear';

  const hairColor = new THREE.Color(0x3a3029).lerp(new THREE.Color(0xc9c5bd), grey), cover = detail === 'full';
  const strand = keep(new THREE.MeshStandardMaterial({ map: strands, color: hairColor.clone().multiplyScalar(1.05), roughness: 0.86, envMapIntensity: 0.16, alphaTest: 0.32, alphaToCoverage: cover, side: THREE.DoubleSide }));
  const hair = keep(new THREE.MeshStandardMaterial({ map: hairT, color: hairMap === 'bun' ? 0x5d5552 : new THREE.Color(0x40352e).lerp(new THREE.Color(0xffffff), grey), roughness: 0.8, envMapIntensity: 0.2, alphaTest: 0.38, alphaToCoverage: cover, side: THREE.DoubleSide }));
  for (const m of [strand, hair]) {
    // Cards are shaded with the scalp's normal on both faces, and without the bright grazing edge a flat dielectric would give them.
    m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.specularColor *= 0.45; material.specularColorBlended *= 0.45; material.specularF90 = 0.12;'); };
    m.customProgramCacheKey = () => 'tlf-hair';
  }
  const brows = keep(new THREE.MeshStandardMaterial({ map: browT, color: new THREE.Color(0x4a3c33).lerp(new THREE.Color(0xb5b0a8), grey * 0.8), roughness: 0.8, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }));
  const lashes = keep(new THREE.MeshStandardMaterial({ map: lashT, color: 0x1c1613, roughness: 0.8, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  const eyes = keep(new THREE.MeshStandardMaterial({ map: eye, color: 0xd8d2cc, roughness: 0.09, envMapIntensity: 1.15 }));
  const mouth = keep(new THREE.MeshStandardMaterial({ map: teeth, color: 0x9a8f88, roughness: 0.42, envMapIntensity: 0.35 }));
  const boots = keep(new THREE.MeshStandardMaterial({ map: bootT, color: BOOTS[outfit.boots ?? 'brown'] ?? BOOTS.brown, roughness: 0.62, envMapIntensity: 0.7 }));
  const patch = keep(new THREE.MeshStandardMaterial({ map: patchT, roughness: 0.95 }));
  return {
    all,
    of(part) {
      const p = part.replace(/_lod1$/, '');
      if (p === 'head' || p === 'hands') return head; if (p === 'uniform') return uniform; if (p === 'boots') return boots; if (p === 'eyes') return eyes; if (p === 'teeth') return mouth;
      if (p === 'brows') return brows; if (p === 'lashes') return lashes; if (p === 'patch') return patch; if ((p.startsWith('hair_a') && hairMap === 'bun')) return hair; if (/^(hair_|beard|mous)/.test(p)) return strand;
      return gear;
    },
  };
}
