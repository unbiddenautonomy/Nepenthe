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

const VERTEX_HEAD = 'attribute vec4 cut; varying vec3 vSolid, vSolidN, vPlace;\n#include <common>';
const VERTEX = `#include <begin_vertex>
  { float c = cos(cut.w), s = sin(cut.w); mat3 r = mat3(c, 0., -s, 0., 1., 0., s, 0., c); vSolid = r * position + cut.xyz; vSolidN = r * normal; vPlace = position; }`;
const pictureCode = (lying: boolean) => `
  vec3 cw = pow(abs(normalize(vSolidN)), vec3(6.)); cw /= cw.x + cw.y + cw.z;
  vec3 q = vSolid * solidScale;
  diffuseColor.rgb *= (texture2D(solidMap, ${lying ? 'q.yz' : 'q.zy'}) * cw.x + texture2D(solidMap, q.xz) * cw.y + texture2D(solidMap, q.xy) * cw.z).rgb;`;
/** Stone laid flat in a board has no facets of its own, so it is cut into small triangles, each tipped its own way. */
const INLAY = `vec2 g = vSolid.xz * 2.1; g.x += g.y * .5; vec2 cell = floor(g), in_ = fract(g); float half_ = step(1., in_.x + in_.y);
    vec3 odd = fract(sin(vec3(dot(cell, vec2(12.9, 78.2)), dot(cell, vec2(39.3, 11.1)), dot(cell, vec2(73.1, 52.2))) + half_ * 2.4) * 43758.5);
    gn = normalize(gn + (odd - .5) * vec3(.9, 0., .9)); at = (odd - .5) * vec3(.8, .5, .8) + vec3(in_.x - .5, 0., in_.y - .5) * .25;`;
/** Light inside a cut stone: it bends in, meets a few far facets, and leaves towards some part of the room. No second drawing is needed. */
const gemCode = (lying: boolean) => `
  {
    vec3 gv = inverseTransformDirection(-normalize(vViewPosition), viewMatrix), gn = inverseTransformDirection(normal, viewMatrix), light = vec3(0.), at = vPlace - vec3(0., gemHeart, 0.);
    ${lying ? INLAY : ''}
    vec3 dir = refract(gv, gn, 1. / gemIor);
    for (int i = 0; i < 3; i++) {
      vec3 far = normalize(at * vec3(1., .6, 1.) + dir * .5);
      float turn = (floor(atan(far.z, far.x) * 1.4324 + .5 * float(i)) + .5) / 1.4324, rise = (floor(far.y * 3.) + .5) / 3.;
      vec3 facet = vec3(cos(turn) * sqrt(max(0., 1. - rise * rise)), rise, sin(turn) * sqrt(max(0., 1. - rise * rise)));
      vec3 away = refract(dir, -facet, gemIor), leave = dot(away, away) < .01 ? reflect(dir, facet) : away, fringe = facet.zxy * gemFringe;
      light += vec3(gemRoom(leave + fringe).r, gemRoom(leave).g, gemRoom(leave - fringe).b) * (i == 0 ? .55 : i == 1 ? .35 : .25);
      at += dir * .3; dir = reflect(dir, facet);
    }
    float lum = clamp(dot(light, vec3(.3, .5, .2)), 0., 1.6), edge = pow(1. - abs(dot(gv, gn)), 3.);
    vec3 hue = light / max(lum, .05);
    vec3 inside = mix(gemDeep, gemGlow, smoothstep(.04, .95, lum)) * mix(vec3(1.), hue, .55 * smoothstep(.1, .6, lum)) + vec3(pow(max(0., lum - .62), 2.) * 1.6) + gemGlow * edge * .18;
    outgoingLight = totalSpecular + inside * (.42 + .58 * getShadowMask()) + totalDiffuse * .06;
  }
#include <opaque_fragment>`;
const GEM_HEAD = `uniform vec3 gemGlow, gemDeep; uniform float gemIor, gemFringe, gemHeart; varying vec3 vPlace;
/** A jeweller's lamps: bright and dark by turns, which is what makes a cut stone look cut. */
vec3 gemRoom(vec3 d) {
  vec3 q = normalize(d);
  #ifdef ENVMAP_TYPE_CUBE_UV
    q = envMapRotation * q;
    vec3 room = min(vec3(1.4), textureCubeUV(envMap, q, .06).rgb);
  #else
    vec3 room = vec3(.2);
  #endif
  float lamps = sin(q.x * 8. + q.z * 3.) * sin(q.z * 9. - q.y * 5. + 1.) + .4 * sin(q.y * 12. + q.x * 6.);
  return room * .6 + smoothstep(.05, .75, lamps) * vec3(.98, 1., 1.04);
}
void main() {`;

export type Finish = { small: boolean; sharp: number; clear: boolean };
export async function material(theme: Theme, what: Surface | Stuff, o: Finish, lying = false): Promise<MeshStandardMaterial> {
  const s = typeof what === 'string' ? theme.solid[what] : what, map = s.map ? await loadPicture(theme.id, s.map, o.small, o.sharp) : null;
  const polish = !o.small && s.polish ? s.polish : 0, look = { color: new Color(s.colour ?? '#ffffff'), roughness: o.small && s.polish ? Math.max(0.1, s.rough * 0.8) : s.rough, metalness: s.metal ?? 0 };
  const m = polish || s.gem ? new MeshPhysicalMaterial({ ...look, clearcoat: polish, clearcoatRoughness: 0.06, ...(s.gem ? { ior: Math.min(2.3, s.gem.ior) } : {}) }) : new MeshStandardMaterial(look);
  if (s.gem?.clear && o.clear && m instanceof MeshPhysicalMaterial) { m.transmission = 0.5; m.thickness = 0.35; m.dispersion = 1.2; }
  if (!map && !s.gem) return m;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VERTEX_HEAD).replace('#include <begin_vertex>', VERTEX);
    let head = 'varying vec3 vSolid; varying vec3 vSolidN;\n', code = sh.fragmentShader;
    if (map) {
      sh.uniforms.solidMap = { value: map }; sh.uniforms.solidScale = { value: 1 / (s.scale ?? 2) };
      head += 'uniform sampler2D solidMap; uniform float solidScale;\n';
      code = code.replace('#include <map_fragment>', pictureCode(lying));
    }
    if (s.gem) {
      const { ior, glow, deep, clear } = s.gem;
      Object.assign(sh.uniforms, { gemIor: { value: ior }, gemGlow: { value: new Color(glow) }, gemDeep: { value: new Color(deep) }, gemFringe: { value: clear ? 0.09 : 0.03 }, gemHeart: { value: 0.35 } });
      code = code.replace('#include <shadowmask_pars_fragment>', '').replace('void main() {', `#include <shadowmask_pars_fragment>\n${GEM_HEAD}`).replace('#include <opaque_fragment>', gemCode(lying));
    }
    sh.fragmentShader = head + code;
  };
  m.customProgramCacheKey = () => `${map ? 'solid' : ''}${lying ? 'lying' : ''}${s.gem ? 'gem' : ''}`;
  return m;
}
