import * as THREE from 'three';
import { NOISE } from '../shaders/common';
import type { Assets } from '../assets';
import type { Quality } from '../quality';
import { GlowDot } from './Earth';

const VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vObj;
void main(){
  vUv = uv;
  vObj = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tMap, tNormal;
uniform vec3 uSun, uCam, uFill;
uniform float uSunE, uRelief, uDetail, uFillE;
varying vec2 vUv;
varying vec3 vObj;
${NOISE}
const float PI = 3.14159265359;
void main(){
  vec3 N = normalize(vObj);
  vec3 T = normalize(cross(vec3(0., 1., 0.), N) + vec3(1e-6, 0., 0.));
  vec3 B = cross(N, T);
  vec3 V = normalize(uCam - vObj);
  vec3 nm = texture2D(tNormal, vUv).xyz * 2. - 1.;
  vec3 bump = (T * nm.x + B * nm.y) * uRelief;
  float alb = pow(texture2D(tMap, vUv).r, 2.2);
#ifdef DETAIL
  if (uDetail > .001){
    // sub-texel regolith relief for close passes
    vec3 p = N * 900.;
    float e = .35;
    float n0 = fbm5(p);
    vec3 g = vec3(fbm5(p + vec3(e, 0., 0.)) - n0, fbm5(p + vec3(0., e, 0.)) - n0, fbm5(p + vec3(0., 0., e)) - n0) / e;
    bump -= (g - N * dot(g, N)) * .55 * uDetail;
    alb *= 1. + (n0 - .5) * .25 * uDetail;
  }
#endif
  vec3 Ns = normalize(N + bump);
  float mu0g = dot(N, uSun);
  float mu0 = max(dot(Ns, uSun), 0.);
  float mu = max(dot(Ns, V), 0.);
  // dusty surfaces scatter back toward the light: blend Lambert with Lommel-Seeliger
  float ls = 2. * mu0 / (mu0 + mu + .02);
  float f = mix(mu0, ls, .5) * smoothstep(-.015, .06, mu0g);
  // opposition surge
  f *= 1. + .35 * pow(max(dot(V, uSun), 0.), 24.);
  vec3 tint = vec3(1., .965, .92);
  vec3 col = alb * tint * f * uSunE / PI * .72;
  col += alb * vec3(.55, .72, 1.) * uFillE * max(dot(Ns, uFill) * .7 + .3, 0.);
  // horizon glow: sunlight grazing the limb when the Sun stands behind the Moon, as the Apollo crews sketched it
  float cs = dot(-V, uSun);
  float rim = pow(1. - max(dot(N, V), 0.), 7.);
  col += vec3(1., .93, .82) * rim * (smoothstep(.72, .995, cs) * .04 + pow(smoothstep(.94, 1., cs), 3.) * .9);
  gl_FragColor = vec4(col, 1.);
}`;

export class Moon {
  readonly group = new THREE.Group();
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  readonly dot = new GlowDot(0xd8d4cc);
  private tmpQ = new THREE.Quaternion();
  private tmpV = new THREE.Vector3();
  private files: string[] = [];
  /** direction (world) of a secondary soft light, e.g. earthshine */
  readonly fillDir = new THREE.Vector3(0, 1, 0);

  constructor(private quality: Quality) {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      defines: quality.detail ? { DETAIL: 1 } : {},
      uniforms: {
        tMap: { value: null }, tNormal: { value: null },
        uSun: { value: new THREE.Vector3(1, 0, 0) },
        uCam: { value: new THREE.Vector3() },
        uFill: { value: new THREE.Vector3(0, 1, 0) },
        uSunE: { value: 5.2 },
        uFillE: { value: 0.012 },
        uRelief: { value: 2.0 },
        uDetail: { value: 0 },
      },
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, quality.sphereSegs, quality.sphereSegs / 2), this.mat);
    this.group.add(this.mesh, this.dot.mesh);
  }

  async load(assets: Assets) {
    const q = this.quality;
    this.files = [`moon_${q.big}.jpg`, `moon_normal_${q.mid}.jpg`];
    const [map, normal] = await Promise.all([
      assets.texture(this.files[0], { red: true, anisotropy: q.anisotropy }),
      assets.texture(this.files[1], { anisotropy: q.anisotropy }),
    ]);
    this.mat.uniforms.tMap.value = map;
    this.mat.uniforms.tNormal.value = normal;
  }

  textureFiles() { return this.files; }

  update(camera: THREE.PerspectiveCamera, sunDir: THREE.Vector3, viewportH: number) {
    this.group.updateWorldMatrix(true, true);
    const u = this.mat.uniforms;
    const camPos = camera.getWorldPosition(this.tmpV);
    const centre = this.group.getWorldPosition(new THREE.Vector3());
    const dist = camPos.distanceTo(centre) / this.group.scale.x;
    (u.uCam.value as THREE.Vector3).copy(camPos); this.mesh.worldToLocal(u.uCam.value);
    this.mesh.getWorldQuaternion(this.tmpQ).invert();
    (u.uSun.value as THREE.Vector3).copy(sunDir).applyQuaternion(this.tmpQ);
    (u.uFill.value as THREE.Vector3).copy(this.fillDir).applyQuaternion(this.tmpQ);
    u.uDetail.value = THREE.MathUtils.smoothstep(dist, 2.2, 1.2);
    const toCam = camPos.sub(centre).normalize();
    this.dot.update(Math.asin(Math.min(1, 1 / dist)), camera.fov, viewportH, 0.5 + 0.5 * toCam.dot(sunDir), 0.45);
  }
}
