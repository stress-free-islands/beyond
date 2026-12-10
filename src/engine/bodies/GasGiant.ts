import * as THREE from 'three';
import { NOISE } from '../shaders/common';
import type { Assets } from '../assets';
import type { Quality } from '../quality';
import { GlowDot } from './Earth';

// Seen from the surface of a moon, the planet hangs hundreds of thousands of units away while the
// camera's near plane is a hand's width from the lens. At that range the depth buffer has only a
// few steps left across the whole planet, so the globe and its rings cannot be told apart by depth
// and fight pixel by pixel: specks crawling over the disc. A far body therefore does not use its
// true depth. Each of its parts is given one fixed depth just in front of the sky (FAR_Z, as a
// fraction of the far plane): behind all terrain, the rings a step nearer than the globe. Which
// part of the rings the globe hides is worked out geometrically in the ring shader instead.
const FAR_DEPTH = /* glsl */ `
#ifdef FAR_Z
  gl_Position.z = gl_Position.w * FAR_Z;
#endif`;
const FAR_Z_GLOBE = '0.999992', FAR_Z_RINGS = '0.999988';

const VERT = /* glsl */ `
uniform float uOblate;
varying vec2 vUv;
varying vec3 vPos;
varying vec3 vNrm;
void main(){
  vUv = uv;
  // squash the unit sphere into the planet's oblate shape; everything is lit in this "planet space"
  vPos = position * vec3(1., uOblate, 1.);
  vNrm = normalize(position / vec3(1., uOblate, 1.));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vPos, 1.0);
  ${FAR_DEPTH}
}`;

const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tMap;
uniform vec3 uSun, uCam, uRim, uTint, uNightGlow;
uniform float uTime, uSunE, uFlow, uDetail, uRimPower, uRimStrength, uSat, uGain, uTurb;
uniform vec4 uMoons[2];
#ifdef RINGS
uniform sampler2D tRing;
uniform float uRingIn, uRingOut;
#endif
varying vec2 vUv;
varying vec3 vPos;
varying vec3 vNrm;
${NOISE}
const float PI = 3.14159265359;

vec3 flowSample(vec2 uv, float lat){
  // alternating east/west jets, strongest near the equator
  float jet = sin(lat * 17.) * .55 + sin(lat * 29. + 1.3) * .3 + cos(lat * 7.) * .4;
  // a static swirl field the clouds are carried along
  vec2 q = vec2(uv.x * 46., lat * 26.);
  float e = .35;
  float n0 = fbm2d(q);
  vec2 curl = vec2(fbm2d(q + vec2(0., e)) - n0, -(fbm2d(q + vec2(e, 0.)) - n0)) / e;
  vec2 vel = vec2(jet * uFlow, 0.) + curl * uTurb;
  const float T = 300.;
  float t0 = fract(uTime / T), t1 = fract(uTime / T + .5);
  float w = abs(t0 * 2. - 1.);
  vec3 a = texture2D(tMap, uv + vel * (t0 - .5)).rgb;
  vec3 b = texture2D(tMap, uv + vel * (t1 - .5)).rgb;
  return mix(a, b, w);
}

void main(){
  vec3 N = normalize(vNrm);
  vec3 V = normalize(uCam - vPos);
  float lat = asin(clamp(normalize(vPos).y, -1., 1.));
  vec3 alb = flowSample(vUv, lat);
#ifdef DETAIL
  if (uDetail > .001){
    // streaky fine structure for close passes over the cloud tops
    vec3 p = vec3(vUv.x * 900. + uTime * .02, lat * 420., uTime * .006);
    float d = fbm5(p * vec3(.25, 1., 1.)) * .65 + fbm3(p * vec3(1.2, 3., 1.)) * .35;
    alb *= 1. + (d - .5) * .5 * uDetail;
  }
#endif
  alb = pow(max(alb, 0.), vec3(1.08)) * uTint;
  // boosting saturation can push the weakest channel of a deep orange below zero: keep it at zero
  alb = max(mix(vec3(dot(alb, vec3(.2126, .7152, .0722))), alb, uSat), 0.);

  float mu0 = dot(N, uSun);
  float mu = max(dot(N, V), 0.);
  float lit = smoothstep(-.1, .22, mu0) * pow(max(mu0, 0.) + .015, .92);

  // shadows of moons
  for (int i = 0; i < 2; i++){
    vec4 m = uMoons[i];
    if (m.w > 0.){
      vec3 d = m.xyz - vPos;
      float along = dot(d, uSun);
      if (along > 0.){
        float off = length(d - uSun * along);
        lit *= smoothstep(m.w * .75, m.w * 1.35, off);
      }
    }
  }
#ifdef RINGS
  float ringSide = vPos.y * uSun.y;
  if (ringSide < 0.){
    float t = -vPos.y / uSun.y;
    vec3 Q = vPos + uSun * t;
    float u = (length(Q.xz) - uRingIn) / (uRingOut - uRingIn);
    if (u > 0. && u < 1.){
      float a = texture2D(tRing, vec2(u, .5), 2.5).a;
      lit *= pow(1. - a * .985, 1. / max(abs(uSun.y), .12));
    }
  }
#endif
  vec3 col = alb * lit * uSunE / PI * uGain;
  // high haze catching light along the limb
  float rim = pow(max(1. - mu, 0.), uRimPower);
  col += uRim * rim * smoothstep(-.15, .35, mu0) * uRimStrength * uSunE / PI;
  // warm, dim light just before the terminator
  col *= mix(vec3(1.12, .92, .76), vec3(1.), smoothstep(0., .35, mu0));
#ifdef RINGS
  // ring-shine: the sunlit rings softly light the night hemisphere that faces them
  float night = 1. - smoothstep(-.1, .2, mu0);
  col += alb * vec3(1., .93, .8) * .012 * uSunE * night * max(N.y * sign(uSun.y), 0.);
#endif
  col += uNightGlow * rim;
  gl_FragColor = vec4(col, 1.);
}`;

export interface GasGiantLook {
  texture: string;
  oblate: number;
  /** zonal flow amplitude (uv units over one cycle) */
  flow: number;
  turbulence: number;
  rim: [number, number, number];
  rimPower: number;
  rimStrength: number;
  tint: [number, number, number];
  saturation: number;
  gain: number;
  sunE: number;
  dot: THREE.ColorRepresentation;
  rings?: { inner: number; outer: number; texture: THREE.Texture | null };
}

export class GasGiant {
  readonly group = new THREE.Group();
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  readonly dot: GlowDot;
  private tmpQ = new THREE.Quaternion();
  private tmpV = new THREE.Vector3();
  private centre = new THREE.Vector3();
  /** up to two moons that cast shadows: world position + radius */
  shadowCasters: { position: THREE.Vector3; radius: number }[] = [];
  /** sun and camera in planet space, for anything else that shares this frame (e.g. rings) */
  readonly sunLocal = new THREE.Vector3();
  readonly camLocal = new THREE.Vector3();

  constructor(private quality: Quality, readonly look: GasGiantLook) {
    const defines: Record<string, number> = {};
    if (quality.detail) defines.DETAIL = 1;
    if (look.rings) defines.RINGS = 1;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      defines,
      uniforms: {
        tMap: { value: null },
        tRing: { value: look.rings?.texture ?? null },
        uRingIn: { value: look.rings?.inner ?? 1 },
        uRingOut: { value: look.rings?.outer ?? 2 },
        uSun: { value: new THREE.Vector3(1, 0, 0) },
        uCam: { value: new THREE.Vector3() },
        uRim: { value: new THREE.Vector3(...look.rim) },
        uTint: { value: new THREE.Vector3(...look.tint) },
        uNightGlow: { value: new THREE.Vector3(0, 0, 0) },
        uTime: { value: 0 },
        uSunE: { value: look.sunE },
        uFlow: { value: look.flow },
        uTurb: { value: look.turbulence },
        uDetail: { value: 0 },
        uRimPower: { value: look.rimPower },
        uRimStrength: { value: look.rimStrength },
        uSat: { value: look.saturation },
        uGain: { value: look.gain },
        uOblate: { value: look.oblate },
        uMoons: { value: [new THREE.Vector4(), new THREE.Vector4()] },
      },
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, quality.sphereSegs, quality.sphereSegs / 2), this.mat);
    this.mesh.frustumCulled = false;
    this.dot = new GlowDot(look.dot);
    this.group.add(this.mesh, this.dot.mesh);
  }

  async load(assets: Assets) {
    this.mat.uniforms.tMap.value = await assets.texture(this.look.texture, { srgb: true, anisotropy: this.quality.anisotropy });
  }

  /** Call once for a planet that hangs in a surface's sky: see FAR_DEPTH. */
  setFar() {
    this.mat.defines.FAR_Z = FAR_Z_GLOBE;
    this.mat.needsUpdate = true;
  }

  setRingTexture(tex: THREE.Texture) {
    this.mat.uniforms.tRing.value = tex;
  }

  update(time: number, camera: THREE.PerspectiveCamera, sunDir: THREE.Vector3, viewportH: number) {
    this.group.updateWorldMatrix(true, true);
    const u = this.mat.uniforms;
    u.uTime.value = time;
    const camPos = camera.getWorldPosition(this.tmpV);
    this.group.getWorldPosition(this.centre);
    const dist = camPos.distanceTo(this.centre) / this.group.scale.x;
    this.camLocal.copy(camPos); this.mesh.worldToLocal(this.camLocal);
    (u.uCam.value as THREE.Vector3).copy(this.camLocal);
    this.mesh.getWorldQuaternion(this.tmpQ).invert();
    this.sunLocal.copy(sunDir).applyQuaternion(this.tmpQ);
    (u.uSun.value as THREE.Vector3).copy(this.sunLocal);
    u.uDetail.value = THREE.MathUtils.smoothstep(dist, 3.2, 1.3);
    const moons = u.uMoons.value as THREE.Vector4[];
    for (let i = 0; i < 2; i++) {
      const c = this.shadowCasters[i];
      if (c) {
        const p = this.mesh.worldToLocal(new THREE.Vector3().copy(c.position));
        moons[i].set(p.x, p.y, p.z, c.radius / this.group.scale.x);
      } else moons[i].set(0, 0, 0, 0);
    }
    const toCam = camPos.sub(this.centre).normalize();
    this.dot.update(Math.asin(Math.min(1, 1 / dist)), camera.fov, viewportH, 0.5 + 0.5 * toCam.dot(sunDir), 0.8);
  }
}

// ---------------------------------------------------------------------------------------------------------

const RING_VERT = /* glsl */ `
attribute float aR;
varying vec3 vPos;
varying float vR;
void main(){
  vPos = position;
  vR = aR;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  ${FAR_DEPTH}
}`;

const RING_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tRing;
uniform vec3 uSun, uCam;
uniform float uSunE, uOblate;
varying vec3 vPos;
varying float vR;
const float PI = 3.14159265359;
const int STRIPS = 6;
void main(){
  vec3 V = normalize(uCam - vPos);
  float muV = max(abs(V.y), .05), muS = max(abs(uSun.y), .08);
  // the planet's shadow across the rings
  vec3 sq = vec3(1., 1. / uOblate, 1.);
  vec3 p = vPos * sq;
  vec3 l = normalize(uSun * sq);
  float b = dot(p, l);
  float shadow = 1.;
  if (b < 0.) shadow = smoothstep(.985, 1.02, sqrt(max(dot(p, p) - b * b, 0.)));
  // the part of the rings behind the globe: where the line of sight to this point passes through
  // the planet. Found from the geometry, so it is exact at any distance and its edge can be soft.
  vec3 eye = uCam * sq, ray = p - eye;
  float miss = length(eye + ray * clamp(-dot(eye, ray) / dot(ray, ray), 0., 1.));
  float seen = smoothstep(-.7, .7, (miss - 1.) / max(fwidth(miss), 1e-5));
  if (seen <= 0.) discard;
  float c = dot(V, uSun);
  float back = .62 + .38 * pow(max(c, 0.), 3.);
  float fwd = pow(max(-c, 0.), 5.);
  bool lit = V.y * uSun.y > 0.;
  // Seen near edge-on, opacity is a very steep function of density: a faint ringlet turns solid, so
  // a pixel is either fully in it or not, and its edge breaks into stair-steps and dashes. Split the
  // pixel into strips across the rings instead, read the average density of each strip (the gradient
  // picks the matching mip level), shade each strip, and average the results. The average is taken
  // through the same reversible tone curve the final pass uses for its edges: the rings can be many
  // times brighter than white, and averaged plainly a sixth of that is still white, which would
  // leave the edge as hard as before.
  float w = fwidth(vR);
  vec2 strip = vec2(w / float(STRIPS), 0.);
  vec3 sum = vec3(0.);
  float alpha = 0.;
  for (int i = 0; i < STRIPS; i++){
    float u = vR + ((float(i) + .5) / float(STRIPS) - .5) * w;
    vec4 s = textureGrad(tRing, vec2(u, .5), strip, vec2(0.));
    float a = s.a * smoothstep(0., .004, u) * smoothstep(1., .996, u);
    float tau = -log(max(1. - a * .98, 1e-3));
    float alphaView = 1. - exp(-tau / muV);
    // sunlit face: dense rings reflect, tenuous ones glow when looking toward the sun.
    // dark face: only light filtering through; thin rings shine, the dense B ring goes nearly black
    float S = lit ? back + fwd * (1. - a) * 1.6 : exp(-tau / muS) * (1.5 + fwd * 6.) + .04;
    // the map's colour is only meaningful where the rings are dense; thin dusty lanes scatter a neutral warm grey
    vec3 tint = mix(vec3(.74, .7, .64), s.rgb, smoothstep(.1, .55, a));
    // planet-shine keeps the shadowed arc from going flat black
    vec3 col = tint * (S * shadow * uSunE / PI * 1.05 + .006 * uSunE * (1. - shadow)) * alphaView;
    sum += col / (1. + max(col.r, max(col.g, col.b)));
    alpha += alphaView;
  }
  sum *= seen / float(STRIPS); alpha *= seen / float(STRIPS);
  if (alpha < .002) discard;
  // colour already multiplied by opacity (the material blends it that way)
  gl_FragColor = vec4(sum / max(1. - max(sum.r, max(sum.g, sum.b)), 1e-3), alpha);
}`;

export class Rings {
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  constructor(readonly inner: number, readonly outer: number, oblate: number, sunE: number) {
    const SEG = 512;
    // The mesh reaches a little past both edges of the rings (aR runs from -MARGIN to 1 + MARGIN and
    // the shader draws nothing outside 0..1), so that a pixel whose centre falls just outside still
    // gets its share of the edge. Without it the outline is cut by the mesh and cannot be smoothed.
    const MARGIN = 0.12, width = outer - inner, r0 = inner - MARGIN * width, r1 = outer + MARGIN * width;
    const pos = new Float32Array((SEG + 1) * 2 * 3), aR = new Float32Array((SEG + 1) * 2);
    const idx: number[] = [];
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      pos.set([c * r0, 0, s * r0, c * r1, 0, s * r1], i * 6);
      aR.set([-MARGIN, 1 + MARGIN], i * 2);
      if (i < SEG) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aR', new THREE.BufferAttribute(aR, 1));
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: RING_VERT,
      fragmentShader: RING_FRAG,
      uniforms: {
        tRing: { value: null },
        uSun: { value: new THREE.Vector3(1, 0, 0) },
        uCam: { value: new THREE.Vector3() },
        uSunE: { value: sunE },
        uOblate: { value: oblate },
      },
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }
  /** Call once for rings around a planet that hangs in a surface's sky: see FAR_DEPTH. */
  setFar() {
    this.mat.defines = { ...this.mat.defines, FAR_Z: FAR_Z_RINGS };
    this.mat.needsUpdate = true;
  }
  update(sunLocal: THREE.Vector3, camLocal: THREE.Vector3) {
    (this.mat.uniforms.uSun.value as THREE.Vector3).copy(sunLocal);
    (this.mat.uniforms.uCam.value as THREE.Vector3).copy(camLocal);
  }
}

// ---------------------------------------------------------------------------------------------------------

const MOON_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uSun, uCam, uColorA, uColorB, uHaze;
uniform float uSunE, uScale, uHazeAmt;
varying vec3 vObj;
${NOISE}
const float PI = 3.14159265359;
void main(){
  vec3 N = normalize(vObj);
  vec3 V = normalize(uCam - vObj);
  float n = fbm5(N * uScale) * .6 + fbm5(N * uScale * 4.3 + 7.) * .4;
  vec3 alb = mix(uColorA, uColorB, smoothstep(.3, .7, n));
  float mu0 = dot(N, uSun), mu = max(dot(N, V), 0.);
  float f = mix(max(mu0, 0.), 2. * max(mu0, 0.) / (max(mu0, 0.) + mu + .02), .4) * smoothstep(-.03, .08, mu0);
  vec3 col = alb * f * uSunE / PI;
  col = mix(col, uHaze * smoothstep(-.2, .4, mu0) * uSunE / PI, uHazeAmt * (.35 + .65 * pow(max(1. - mu, 0.), 2.)));
  gl_FragColor = vec4(col, 1.);
}`;

/** A small procedural moon: enough for a point of interest in the distance or a shadow on its planet. */
export class SmallMoon {
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  readonly dot: GlowDot;
  readonly group = new THREE.Group();
  private tmpQ = new THREE.Quaternion();
  private tmpV = new THREE.Vector3();
  constructor(readonly radius: number, a: THREE.ColorRepresentation, b: THREE.ColorRepresentation, sunE: number, scale = 3, haze?: THREE.ColorRepresentation) {
    const ca = new THREE.Color(a), cb = new THREE.Color(b), ch = new THREE.Color(haze ?? 0);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `varying vec3 vObj; void main(){ vObj = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: MOON_FRAG,
      uniforms: {
        uSun: { value: new THREE.Vector3(1, 0, 0) }, uCam: { value: new THREE.Vector3() },
        uColorA: { value: new THREE.Vector3(ca.r, ca.g, ca.b) }, uColorB: { value: new THREE.Vector3(cb.r, cb.g, cb.b) },
        uHaze: { value: new THREE.Vector3(ch.r, ch.g, ch.b) }, uHazeAmt: { value: haze ? 0.8 : 0 },
        uSunE: { value: sunE }, uScale: { value: scale },
      },
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), this.mat);
    this.dot = new GlowDot(new THREE.Color(a).lerp(new THREE.Color(0xffffff), 0.5));
    this.group.add(this.mesh, this.dot.mesh);
    this.group.scale.setScalar(radius);
  }
  update(camera: THREE.PerspectiveCamera, sunDir: THREE.Vector3, viewportH: number, dotGain = 0.3) {
    this.group.updateWorldMatrix(true, true);
    const u = this.mat.uniforms;
    const camPos = camera.getWorldPosition(this.tmpV);
    (u.uCam.value as THREE.Vector3).copy(camPos); this.mesh.worldToLocal(u.uCam.value);
    this.mesh.getWorldQuaternion(this.tmpQ).invert();
    (u.uSun.value as THREE.Vector3).copy(sunDir).applyQuaternion(this.tmpQ);
    const dist = camPos.distanceTo(this.group.position) / this.radius;
    const toCam = camPos.sub(this.group.position).normalize();
    this.dot.update(Math.asin(Math.min(1, 1 / Math.max(dist, 1))), camera.fov, viewportH, 0.5 + 0.5 * toCam.dot(sunDir), dotGain);
  }
}
