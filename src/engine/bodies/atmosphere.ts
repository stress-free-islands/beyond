import * as THREE from 'three';
import { DITHER, RAY_SPHERE } from '../shaders/common';

/**
 * Single-scattering atmosphere (Rayleigh + Mie + ozone) for a planet of radius 1.
 * Sunlight transmittance is precomputed into a small LUT (after Bruneton & Neyret),
 * so the view ray march needs only one texture fetch per step and sunsets come out right.
 */
export interface AtmoParams {
  /** shell thickness in planet radii */
  Hatm: number;
  HR: number;
  HM: number;
  betaR: [number, number, number];
  betaM: number;
  betaMExt: number;
  betaO: [number, number, number];
  ozoneCenter: number;
  ozoneWidth: number;
  g: number;
}

/** Earth, with the vertical scale stretched by `s` (optical depths are preserved). */
export function earthAtmosphere(s = 1.6): AtmoParams {
  const R = 6371; // km
  const k = 6.371e6 / s; // per-metre coefficients -> per planet radius
  return {
    Hatm: (100 / R) * s,
    HR: (8 / R) * s,
    HM: (1.2 / R) * s,
    betaR: [5.802e-6 * k, 13.558e-6 * k, 33.1e-6 * k],
    betaM: 3.996e-6 * k,
    betaMExt: 4.44e-6 * k,
    betaO: [0.65e-6 * k, 1.881e-6 * k, 0.085e-6 * k],
    ozoneCenter: (25 / R) * s,
    ozoneWidth: (15 / R) * s,
    g: 0.78,
  };
}

const LUT_W = 128, LUT_H = 48;

export function buildTransmittanceLUT(p: AtmoParams): THREE.DataTexture {
  const data = new Uint16Array(LUT_W * LUT_H * 4);
  const Ratm = 1 + p.Hatm;
  const STEPS = 48;
  for (let j = 0; j < LUT_H; j++) {
    const hv = j / (LUT_H - 1);
    const r = 1 + hv * hv * p.Hatm;
    const muH = -Math.sqrt(Math.max(0, 1 - 1 / (r * r)));
    for (let i = 0; i < LUT_W; i++) {
      const x = i / (LUT_W - 1);
      const mu = muH + x * x * (1 - muH);
      // distance to the top of the atmosphere along the ray
      const disc = r * r * (mu * mu - 1) + Ratm * Ratm;
      const tExit = -r * mu + Math.sqrt(Math.max(disc, 0));
      const ds = tExit / STEPS;
      let oR = 0, oM = 0, oO = 0;
      for (let s = 0; s < STEPS; s++) {
        const t = (s + 0.5) * ds;
        const h = Math.max(Math.sqrt(r * r + t * t + 2 * r * t * mu) - 1, 0);
        oR += Math.exp(-h / p.HR) * ds;
        oM += Math.exp(-h / p.HM) * ds;
        oO += Math.max(0, 1 - Math.abs(h - p.ozoneCenter) / p.ozoneWidth) * ds;
      }
      const o = (j * LUT_W + i) * 4;
      for (let c = 0; c < 3; c++) {
        const tau = p.betaR[c] * oR + p.betaMExt * oM + p.betaO[c] * oO;
        data[o + c] = THREE.DataUtils.toHalfFloat(Math.exp(-tau));
      }
      data[o + 3] = THREE.DataUtils.toHalfFloat(1);
    }
  }
  const tex = new THREE.DataTexture(data, LUT_W, LUT_H, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** GLSL: sunlight transmittance at radius r for sun-zenith cosine mu. Needs `tTrans` and `uHatm`. */
export const SUN_TRANS = /* glsl */ `
vec3 sunTrans(float r, float mu){
  float muH = -sqrt(max(0., 1. - 1. / (r * r)));
  float x = (mu - muH) / (1. - muH);
  float vis = smoothstep(-.003, .003, x);
  vec2 uv = vec2(sqrt(max(x, 0.)), sqrt(clamp((r - 1.) / uHatm, 0., 1.)));
  uv = (uv * vec2(${LUT_W - 1}., ${LUT_H - 1}.) + .5) / vec2(${LUT_W}., ${LUT_H}.);
  return texture2D(tTrans, uv).rgb * vis;
}
`;

export const ATMO_VERT = /* glsl */ `
varying vec3 vObj;
void main(){
  vObj = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** Fragment shader for the atmosphere shell (front faces; camera outside the shell). Output is premultiplied: rgb = in-scatter, a = 1 - transmittance. */
export function atmoFrag(steps: number): string {
  return /* glsl */ `
precision highp float;
uniform sampler2D tTrans;
uniform vec3 uSun, uCam;
uniform float uHatm, uHR, uHM, uSunE, uG, uOzC, uOzW, uBetaM, uBetaMExt, uFade, uAirglow;
uniform vec3 uBetaR, uBetaO;
varying vec3 vObj;
${RAY_SPHERE}
${DITHER}
${SUN_TRANS}
const float PI = 3.14159265359;
#define STEPS ${steps}

void main(){
  vec3 ro = uCam;
  vec3 rd = normalize(vObj - uCam);
  float Ratm = 1. + uHatm;
  float b = dot(ro, rd);
  vec3 q = ro - b * rd;                 // closest approach to the centre
  float d2 = dot(q, q);
  float sa = sqrt(max(Ratm * Ratm - d2, 0.));
  // signed distances along the ray, measured from the closest-approach point
  float s0 = max(-sa, b);               // the camera itself sits at s = b
  float s1 = sa;
  bool ground = d2 < 1. && b < 0.;
  if (ground) s1 = -sqrt(1. - d2);
  float len = s1 - s0;
  if (len <= 0.) discard;

  float jitter = ign(gl_FragCoord.xy);
  vec3 sumR = vec3(0.), sumM = vec3(0.), sumA = vec3(0.);
  float sumG = 0.;
  float oR = 0., oM = 0., oO = 0.;
  float prevS = s0;
  for (int i = 0; i < STEPS; i++){
    // concentrate samples where the air is: near the ground hit, or around the tangent point
    float u = (float(i) + .35 + .3 * jitter) / float(STEPS);
    float ue = (float(i) + 1.) / float(STEPS);
    float s, sEnd;
    if (ground){
      s = s1 - len * (1. - u) * (1. - u);
      sEnd = s1 - len * (1. - ue) * (1. - ue);
    } else {
      float x = 2. * u - 1., xe = 2. * ue - 1.;
      float m = .5 * (s0 + s1), hl = .5 * len;
      s = m + hl * x * abs(x);
      sEnd = m + hl * xe * abs(xe);
    }
    float ds = sEnd - prevS;
    prevS = sEnd;
    vec3 p = q + rd * s;
    float r = length(p);
    float h = max(r - 1., 0.);
    float dR = exp(-h / uHR) * ds;
    float dM = exp(-h / uHM) * ds;
    float dO = max(0., 1. - abs(h - uOzC) / uOzW) * ds;
    oR += dR * .5; oM += dM * .5; oO += dO * .5;
    vec3 Tv = exp(-(uBetaR * oR + uBetaMExt * oM + uBetaO * oO));
    oR += dR * .5; oM += dM * .5; oO += dO * .5;
    float mu = dot(p, uSun) / r;
    vec3 Ts = sunTrans(r, mu);
    sumR += Tv * Ts * dR;
    sumM += Tv * Ts * dM;
    // stand-in for multiple scattering: a soft twilight that survives a little past the terminator
    sumA += Tv * dR * smoothstep(-.28, .25, mu);
    // airglow: a thin emitting layer high up, visible edge-on along the night limb
    float hg = (h - uHatm * .6) / (uHatm * .04);
    sumG += exp(-hg * hg) * ds * smoothstep(.1, -.25, mu);
  }
  vec3 Tview = exp(-(uBetaR * oR + uBetaMExt * oM + uBetaO * oO));
  float c = dot(rd, uSun);
  float phR = 3. / (16. * PI) * (1. + c * c);
  float g = uG, g2 = g * g;
  float phM = 3. / (8. * PI) * ((1. - g2) * (1. + c * c)) / ((2. + g2) * pow(1. + g2 - 2. * g * c, 1.5));
  vec3 L = uSunE * (uBetaR * sumR * phR + uBetaM * sumM * phM);
  L += uSunE * uBetaR * sumA * vec3(.5, .75, 1.) * .012;
  L += vec3(.42, 1., .4) * sumG * uAirglow;
  float a = 1. - dot(Tview, vec3(.3333));
  gl_FragColor = vec4(L * uFade, a * uFade);
}`;
}

export function atmoUniforms(p: AtmoParams, lut: THREE.Texture, sunE: number) {
  return {
    tTrans: { value: lut },
    uSun: { value: new THREE.Vector3(1, 0, 0) },
    uCam: { value: new THREE.Vector3() },
    uHatm: { value: p.Hatm },
    uHR: { value: p.HR },
    uHM: { value: p.HM },
    uSunE: { value: sunE },
    uG: { value: p.g },
    uOzC: { value: p.ozoneCenter },
    uOzW: { value: p.ozoneWidth },
    uBetaR: { value: new THREE.Vector3(...p.betaR) },
    uBetaM: { value: p.betaM },
    uBetaMExt: { value: p.betaMExt },
    uBetaO: { value: new THREE.Vector3(...p.betaO) },
    uFade: { value: 1 },
    uAirglow: { value: 0.42 },
  };
}
