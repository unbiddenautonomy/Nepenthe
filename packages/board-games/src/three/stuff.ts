/** Theme materials. Stone and wood are solid all through: the picture is laid from three sides, so a turned piece shows no seam. */
import { Color, MeshPhysicalMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture } from 'three';
import type { Stuff, Surface, Theme } from '../../themes/types.ts';
import { picture } from '../../themes/index.ts';

const loader = new TextureLoader(), known = new Map<string, Promise<Texture>>();
export function loadPicture(theme: string, name: string, small: boolean, sharp: number): Promise<Texture> {
  const url = picture(theme, name, small);
  if (!url) return Promise.reject(new Error(`${theme} has no picture called ${name}`));
  let t = known.get(url);
  if (!t) { t = loader.loadAsync(url).then((x) => { x.wrapS = x.wrapT = RepeatWrapping; x.colorSpace = SRGBColorSpace; x.anisotropy = sharp; return x; }); known.set(url, t); t.catch(() => known.delete(url)); }
  return t;
}

const VERTEX_HEAD = 'attribute vec4 cut; attribute float worn; varying vec3 vSolid, vSolidN, vSolidEye; varying float vWorn;\n#include <common>';
const VERTEX = `#include <begin_vertex>
  { float c = cos(cut.w), s = sin(cut.w); mat3 r = mat3(c, 0., -s, 0., 1., 0., s, 0., c); vSolid = r * position + cut.xyz; vSolidN = r * normal; vWorn = worn;
    vSolidEye = r * (transpose(mat3(modelViewMatrix)) * -(modelViewMatrix * vec4(position, 1.)).xyz); }`;
const pictureCode = (lying: boolean) => `
  vec3 cw = pow(abs(normalize(vSolidN)), vec3(6.)); cw /= cw.x + cw.y + cw.z;
  vec3 q = vSolid * solidScale;
  diffuseColor.rgb *= (texture2D(solidMap, ${lying ? 'q.yz' : 'q.zy'}) * cw.x + texture2D(solidMap, q.xz) * cw.y + texture2D(solidMap, q.xy) * cw.z).rgb;`;
/** Grooves and undercuts of a piece see less of the room, so they are lit and reflect less. */
const WORN = `#include <aomap_fragment>
  { float open = vWorn * vWorn; reflectedLight.indirectDiffuse *= open; reflectedLight.directDiffuse *= .45 + .55 * vWorn; reflectedLight.indirectSpecular *= open * open;
  #ifdef USE_CLEARCOAT
    clearcoatSpecularIndirect *= open * open;
  #endif
  }`;
/** Light that went into the stone and came out again: strongest at thin edges and on the side away from the lamp. */
const SOAK = (looks: number) => `
  { vec3 toEye = normalize(vViewPosition); float edge = pow(1. - clamp(dot(normal, toEye), 0., 1.), 2.2), away = .5;
  #if NUM_DIR_LIGHTS > 0
    away = clamp(.5 - .5 * dot(normal, directionalLights[0].direction), 0., 1.);
  #endif
    vec3 glow = soakColour * soakDeep * (.16 + .5 * edge + .3 * away * away) * vWorn;
  ${looks ? `
    // The veins a little way below the surface, seen along the bent line of sight, so they glide under the polish.
    vec3 sn = normalize(vSolidN), within = refract(-normalize(vSolidEye), sn, .62), iw = pow(abs(sn), vec3(6.)); iw /= iw.x + iw.y + iw.z;
    float lit = 0.;
    for (int i = 1; i <= ${looks}; i++) { vec3 d = (vSolid + within * .11 * float(i)) * solidScale; vec3 c = texture2D(solidMap, d.zy).rgb * iw.x + texture2D(solidMap, d.xz).rgb * iw.y + texture2D(solidMap, d.xy).rgb * iw.z; lit += max(c.r, max(c.g, c.b)); }
    lit /= soakBase * ${looks}.; glow *= .2 + min(2.6, .55 * lit * lit);` : ''}
    outgoingLight += glow; }`;
/** Fibres in the stone throw the lamp back in one band, at right angles to themselves. The pale layers hold more of them, so the band breaks up along the grain. A flat top would light up all at once, so it takes less. */
const SHEEN = `
  #if NUM_DIR_LIGHTS > 0
  { vec3 half_ = normalize(directionalLights[0].direction + normalize(vViewPosition)), grain = normalize((viewMatrix * vec4(.25, 1., .35, 0.)).xyz), lie = normalize(grain - normal * dot(grain, normal)); float silk = sqrt(max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b))), along = dot(lie, half_) + (silk - .4) * .35, top = smoothstep(.93, 1., dot(normal, normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz)));
    outgoingLight += sheenBand * pow(max(0., 1. - along * along), sheenTight) * smoothstep(-.1, .5, dot(normal, half_)) * silk * (1. - .72 * top) * vWorn; }
  #endif`;

export type Finish = { small: boolean; sharp: number };
export async function material(theme: Theme, what: Surface | Stuff, o: Finish, lying = false): Promise<MeshStandardMaterial> {
  const s = typeof what === 'string' ? theme.solid[what] : what, map = s.map ? await loadPicture(theme.id, s.map, o.small, o.sharp) : null;
  const polish = !o.small && s.polish ? s.polish : 0, look = { color: new Color(s.colour ?? '#ffffff'), roughness: o.small && s.polish ? Math.max(0.1, s.rough * 0.8) : s.rough, metalness: s.metal ?? 0 };
  const m = polish ? new MeshPhysicalMaterial({ ...look, clearcoat: polish, clearcoatRoughness: Math.max(0.06, s.rough * 0.45), ...(s.pearl ? { iridescence: s.pearl, iridescenceIOR: 1.9, iridescenceThicknessRange: [260, 260] } : {}) }) : new MeshStandardMaterial(look), { soak, sheen } = lying ? {} as Stuff : s;
  if (!map && !soak && !sheen) return m;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VERTEX_HEAD).replace('#include <begin_vertex>', VERTEX);
    let head = 'varying vec3 vSolid, vSolidN, vSolidEye; varying float vWorn;\n', code = sh.fragmentShader, extra = '';
    if (map) {
      sh.uniforms.solidMap = { value: map }; sh.uniforms.solidScale = { value: 1 / (s.scale ?? 2) };
      head += 'uniform sampler2D solidMap; uniform float solidScale;\n';
      code = code.replace('#include <map_fragment>', pictureCode(lying));
    }
    if (!lying) code = code.replace('#include <aomap_fragment>', WORN);
    if (soak) { Object.assign(sh.uniforms, { soakColour: { value: new Color(soak.colour) }, soakDeep: { value: soak.deep }, soakBase: { value: soak.base ?? 0.5 } }); head += 'uniform vec3 soakColour; uniform float soakDeep, soakBase;\n'; extra += SOAK(map ? (o.small ? 1 : 2) : 0); }
    if (sheen) { Object.assign(sh.uniforms, { sheenBand: { value: new Color(sheen.colour).multiplyScalar(sheen.power) }, sheenTight: { value: sheen.tight } }); head += 'uniform vec3 sheenBand; uniform float sheenTight;\n'; extra += SHEEN; }
    sh.fragmentShader = head + (extra ? code.replace('#include <opaque_fragment>', `${extra}\n#include <opaque_fragment>`) : code);
  };
  m.customProgramCacheKey = () => `${map ? 'solid' : ''}${lying ? 'lying' : ''}${soak ? 'soak' : ''}${sheen ? 'sheen' : ''}`;
  return m;
}
