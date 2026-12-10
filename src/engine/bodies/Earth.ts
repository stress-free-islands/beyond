import * as THREE from 'three';
import { NOISE } from '../shaders/common';
import type { Assets } from '../assets';
import type { Quality } from '../quality';
import { ATMO_VERT, SUN_TRANS, atmoFrag, atmoUniforms, buildTransmittanceLUT, earthAtmosphere } from './atmosphere';

const SUN_E = 5.2;

const SURF_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vObj;
void main(){
  vUv = uv;
  vObj = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SURF_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tDay, tNight, tClouds, tSpec, tNormal, tTrans;
uniform vec3 uSun, uCam;
uniform float uCloudShift, uDetail, uSunE, uHatm, uLights, uRelief;
varying vec2 vUv;
varying vec3 vObj;
${NOISE}
${SUN_TRANS}
const float PI = 3.14159265359;
const float TAU = 6.28318530718;

float shape(float c){ return smoothstep(.03, .92, c); }

void main(){
  vec3 N = normalize(vObj);
  vec3 T = normalize(cross(vec3(0., 1., 0.), N) + vec3(1e-6, 0., 0.));
  vec3 B = cross(N, T);
  vec3 V = normalize(uCam - vObj);
  float mu = dot(N, uSun);
  float cosLat = max(sqrt(1. - N.y * N.y), .06);

  // ---------- clouds
  vec2 cuv = vec2(vUv.x + uCloudShift, vUv.y);
  float cRaw = texture2D(tClouds, cuv).r;
  float c = cRaw;
#ifdef DETAIL
  if (uDetail > .001){
    // synthesise fine cloud structure the 8k map cannot hold, so low passes stay crisp
    float a = uCloudShift * TAU, ca = cos(a), sa = sin(a);
    vec3 pc = vec3(N.x * ca + N.z * sa, N.y, N.z * ca - N.x * sa);
    float n = fbm5(pc * 260.);
    float n2 = fbm3(pc * 1100.);
    float edge = smoothstep(.02, .28, c) * (1. - smoothstep(.8, 1., c));
    c = clamp(c + ((n - .5) * .75 + (n2 - .5) * .3) * edge * uDetail, 0., 1.);
  }
#endif
  float cloud = shape(c);
  vec2 sunTB = vec2(dot(uSun, T), dot(uSun, B));
  vec2 toSun = vec2(sunTB.x / (TAU * cosLat), sunTB.y / PI);
  float day = smoothstep(-.06, .12, mu);
  float cShadow = shape(texture2D(tClouds, cuv + toSun * (.0024 / max(mu, .16))).r);
  float cToward = texture2D(tClouds, cuv + toSun * .0011).r;
  float emboss = clamp((cRaw - cToward) * 3.2 + .5, 0., 1.);

  // ---------- land and sea
  vec3 nm = texture2D(tNormal, vUv).xyz * 2. - 1.;
  vec3 Ns = normalize(N + (T * nm.x + B * nm.y) * uRelief);
  float ndl = max(dot(Ns, uSun), 0.) * smoothstep(-.02, .08, mu);
  vec3 albedo = texture2D(tDay, vUv).rgb;
  float ocean = texture2D(tSpec, vUv).r;
  albedo = pow(albedo, vec3(1.06));
  albedo = max(mix(vec3(dot(albedo, vec3(.2126, .7152, .0722))), albedo, 1.12), 0.);
  vec3 Tg = sunTrans(1.0004, mu);
  vec3 Tc = sunTrans(1.0022, mu);
  vec3 skyAmb = vec3(.09, .15, .3) * smoothstep(-.2, .35, mu) * .055;
  vec3 surf = albedo * (Tg * ndl / PI + skyAmb) * uSunE;
  surf *= 1. - .72 * cShadow * day;

  vec3 H = normalize(uSun + V);
  float nh = max(dot(N, H), 0.);
  float nv = max(dot(N, V), 0.);
  float fres = .02 + .98 * pow(max(1. - nv, 0.), 5.);
  float spec = pow(nh, 420.) * 10. + pow(nh, 60.) * .9 + pow(nh, 9.) * .05;
  surf += ocean * Tg * spec * (.3 + 2. * fres) * uSunE * .05 * step(0., mu) * (1. - cShadow * .8);

  // ---------- compose clouds over the surface
  float cl = pow(clamp(mu * 1.15 + .1, 0., 1.), .62);
  vec3 cloudCol = (Tc * cl * (.58 + .42 * emboss) / PI + skyAmb * 1.3) * uSunE * .95;
  vec3 col = mix(surf, cloudCol, cloud * .97);

  // ---------- night side: city lights under drifting cloud, and a breath of moonlight
  float night = smoothstep(.08, -.2, mu);
  float nl = texture2D(tNight, vUv).r;
  nl = pow(nl, 2.2);
  nl = max(nl - .01, 0.);
  nl = nl * (1. + 1.5 * nl);
  col += vec3(1., .64, .3) * nl * uLights * night * (1. - cloud * .88);
  col += (albedo * .35 + vec3(cloud) * .8) * vec3(.28, .4, .7) * .0034 * uSunE * night;

  gl_FragColor = vec4(col, 1.);
}`;

const AURORA_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vObj;
void main(){
  vUv = uv;
  vObj = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const AURORA_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uSun;
uniform float uTime, uGain, uSeed;
varying vec2 vUv;
varying vec3 vObj;
${NOISE}
void main(){
  float t = uTime;
  float x = vUv.x;
  float activity = smoothstep(.36, .72, vnoise2(vec2(x * 9. + t * .012 + uSeed, t * .02)));
  float rays = vnoise2(vec2(x * 260. + t * .09, t * .06 + uSeed)) * .65 + vnoise2(vec2(x * 61. - t * .05, 3. + uSeed)) * .35;
  float fold = vnoise2(vec2(x * 23. + t * .03, 9. + uSeed));
  float h = vUv.y;
  // sharp lower border, long soft rays upward
  float prof = smoothstep(0., .04 + .07 * fold, h) * exp(-h * (2.6 + 5. * (1. - rays)));
  vec3 green = vec3(.12, 1., .42), violet = vec3(.5, .18, .95), red = vec3(.9, .15, .25);
  vec3 col = mix(green, violet, smoothstep(.25, .8, h));
  col = mix(col, red, smoothstep(.7, 1., h) * .5);
  float night = smoothstep(.06, -.22, dot(normalize(vObj), uSun));
  float I = prof * (.04 + 1.9 * rays * rays) * (.06 + activity) * night * uGain;
  gl_FragColor = vec4(col * I, 1.);
}`;

const DOT_FRAG = /* glsl */ `
precision highp float;
varying vec2 vQ;
uniform vec3 uColor;
uniform float uIntensity;
void main(){
  float r = length(vQ);
  if (r > 1.) discard;
  float core = exp(-r * r * 90.);
  float halo = exp(-r * 5.5) * .12;
  gl_FragColor = vec4(uColor * (core * 3. + halo) * uIntensity * pow(1. - r, 1.5), 1.);
}`;

const DOT_VERT = /* glsl */ `
varying vec2 vQ;
uniform float uScale;
void main(){
  vQ = position.xy;
  vec4 mv = modelViewMatrix * vec4(0., 0., 0., 1.);
  // sit just in front of the body's own sphere so other bodies can still hide it
  mv.xyz *= 1. - min(1.4 * length(modelMatrix[0].xyz) / length(mv.xyz), .5);
  mv.xy += position.xy * uScale * -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

/** A soft point of light that stands in for a body once it shrinks below a few pixels. */
export class GlowDot {
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  constructor(color: THREE.ColorRepresentation) {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: DOT_VERT,
      fragmentShader: DOT_FRAG,
      uniforms: { uColor: { value: new THREE.Color(color) }, uIntensity: { value: 0 }, uScale: { value: 0.012 } },
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 50;
  }
  /** angularRadius: apparent radius of the body in radians; lit: 0..1 fraction of the visible disc that is sunlit */
  update(angularRadius: number, fov: number, viewportH: number, lit: number, gain = 1) {
    const pxRadius = (angularRadius / THREE.MathUtils.degToRad(fov)) * viewportH;
    // fade in as the disc drops under ~5 px
    const k = THREE.MathUtils.smoothstep(pxRadius, 6, 1.2);
    const I = (1 - k) * (0.35 + 0.65 * lit) * gain;
    this.mesh.visible = I > 0.002;
    this.mat.uniforms.uIntensity.value = I;
    this.mat.uniforms.uScale.value = Math.tan(THREE.MathUtils.degToRad(fov) / 2) * 0.03;
  }
}

export class Earth {
  /** position / scale this to place the planet; unit radius */
  readonly group = new THREE.Group();
  /** carries the axial tilt */
  readonly tilt = new THREE.Group();
  readonly surface: THREE.Mesh;
  private surfMat: THREE.ShaderMaterial;
  private atmoMat: THREE.ShaderMaterial;
  private atmo: THREE.Mesh;
  private auroras: THREE.Mesh[] = [];
  private auroraMat: THREE.ShaderMaterial[] = [];
  readonly dot = new GlowDot(0x9cc4ff);
  private lut: THREE.DataTexture;
  spin = 0;
  cloudShift = 0;
  /** degrees per second */
  spinRate = 0.03;
  private tmpQ = new THREE.Quaternion();
  private tmpV = new THREE.Vector3();
  private files: string[] = [];

  constructor(private quality: Quality) {
    const params = earthAtmosphere(1.7);
    this.lut = buildTransmittanceLUT(params);
    const segs = quality.sphereSegs;

    this.surfMat = new THREE.ShaderMaterial({
      vertexShader: SURF_VERT,
      fragmentShader: SURF_FRAG,
      defines: quality.detail ? { DETAIL: 1 } : {},
      uniforms: {
        tDay: { value: null }, tNight: { value: null }, tClouds: { value: null }, tSpec: { value: null }, tNormal: { value: null },
        tTrans: { value: this.lut },
        uSun: { value: new THREE.Vector3(1, 0, 0) },
        uCam: { value: new THREE.Vector3() },
        uCloudShift: { value: 0 },
        uDetail: { value: 0 },
        uSunE: { value: SUN_E },
        uHatm: { value: params.Hatm },
        uLights: { value: 1.7 },
        uRelief: { value: 1.6 },
      },
    });
    this.surface = new THREE.Mesh(new THREE.SphereGeometry(1, segs, segs / 2), this.surfMat);

    this.atmoMat = new THREE.ShaderMaterial({
      vertexShader: ATMO_VERT,
      fragmentShader: atmoFrag(quality.atmoSteps),
      uniforms: atmoUniforms(params, this.lut, SUN_E),
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.atmo = new THREE.Mesh(new THREE.SphereGeometry(1 + params.Hatm, segs, segs / 2), this.atmoMat);
    this.atmo.renderOrder = 10;

    this.tilt.add(this.surface, this.atmo);
    for (const south of [false, true]) {
      for (let k = 0; k < 2; k++) {
        const mat = new THREE.ShaderMaterial({
          vertexShader: AURORA_VERT,
          fragmentShader: AURORA_FRAG,
          uniforms: { uSun: { value: new THREE.Vector3(1, 0, 0) }, uTime: { value: 0 }, uGain: { value: k === 0 ? 1.25 : 0.7 }, uSeed: { value: (south ? 40 : 0) + k * 13.7 } },
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(this.auroraGeometry(south, k), mat);
        mesh.renderOrder = 11;
        this.auroras.push(mesh);
        this.auroraMat.push(mat);
        this.tilt.add(mesh);
      }
    }
    this.group.add(this.tilt, this.dot.mesh);
    this.tilt.rotation.set(0.16, 0, -0.36);
  }

  private auroraGeometry(south: boolean, ring: number): THREE.BufferGeometry {
    const SEG = 720;
    const pos = new Float32Array((SEG + 1) * 2 * 3), uv = new Float32Array((SEG + 1) * 2 * 2);
    const idx: number[] = [];
    const base = 18 + ring * 5.5;
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      const colat = THREE.MathUtils.degToRad(base + 2.6 * Math.sin(3 * a + 1 + ring) + 1.5 * Math.sin(7 * a + 2.3) + 0.8 * Math.sin(17 * a + ring * 2));
      const s = Math.sin(colat), c = Math.cos(colat) * (south ? -1 : 1);
      const dx = s * Math.cos(a), dz = s * Math.sin(a);
      const r0 = 1.011, r1 = 1.011 + 0.045 + ring * 0.006;
      pos.set([dx * r0, c * r0, dz * r0, dx * r1, c * r1, dz * r1], i * 6);
      uv.set([i / SEG, 0, i / SEG, 1], i * 4);
      if (i < SEG) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }

  async load(assets: Assets) {
    const q = this.quality;
    const an = q.anisotropy;
    const names = {
      day: `earth_day_${q.big}.jpg`,
      clouds: `earth_clouds_${q.big}.jpg`,
      night: `earth_night_${q.big}.jpg`,
      spec: `earth_spec_${q.mid}.jpg`,
      normal: `earth_normal_${q.mid}.jpg`,
    };
    this.files = Object.values(names);
    const [day, clouds, night, spec, normal] = await Promise.all([
      assets.texture(names.day, { srgb: true, anisotropy: an }),
      assets.texture(names.clouds, { red: true, anisotropy: an }),
      assets.texture(names.night, { red: true, anisotropy: an }),
      assets.texture(names.spec, { red: true, anisotropy: 4 }),
      assets.texture(names.normal, { anisotropy: 4 }),
    ]);
    const u = this.surfMat.uniforms;
    u.tDay.value = day; u.tClouds.value = clouds; u.tNight.value = night; u.tSpec.value = spec; u.tNormal.value = normal;
  }

  textureFiles() { return this.files; }

  /** @param sunDir unit vector toward the sun in world space */
  update(dt: number, time: number, camera: THREE.Camera, sunDir: THREE.Vector3, viewportH: number) {
    this.spin += THREE.MathUtils.degToRad(this.spinRate) * dt;
    this.cloudShift += dt * 0.0000125;
    this.surface.rotation.y = this.spin;
    this.group.updateWorldMatrix(true, true);

    const camPos = camera.getWorldPosition(this.tmpV);
    const dist = camPos.distanceTo(this.group.getWorldPosition(new THREE.Vector3())) / this.group.scale.x;

    // surface works in its own spinning frame
    const su = this.surfMat.uniforms;
    (su.uCam.value as THREE.Vector3).copy(camPos); this.surface.worldToLocal(su.uCam.value);
    this.surface.getWorldQuaternion(this.tmpQ).invert();
    (su.uSun.value as THREE.Vector3).copy(sunDir).applyQuaternion(this.tmpQ);
    su.uCloudShift.value = this.cloudShift;
    su.uDetail.value = THREE.MathUtils.smoothstep(dist, 2.6, 1.25);

    const au = this.atmoMat.uniforms;
    (au.uCam.value as THREE.Vector3).copy(camPos); this.atmo.worldToLocal(au.uCam.value);
    this.atmo.getWorldQuaternion(this.tmpQ).invert();
    (au.uSun.value as THREE.Vector3).copy(sunDir).applyQuaternion(this.tmpQ);

    const showAurora = dist < 9;
    for (let i = 0; i < this.auroras.length; i++) {
      this.auroras[i].visible = showAurora;
      const m = this.auroraMat[i];
      m.uniforms.uTime.value = time;
      (m.uniforms.uSun.value as THREE.Vector3).copy(au.uSun.value);
    }

    // pale blue dot
    const cam = camera as THREE.PerspectiveCamera;
    const toCam = this.tmpV.copy(camPos).sub(this.group.getWorldPosition(new THREE.Vector3())).normalize();
    const lit = 0.5 + 0.5 * toCam.dot(sunDir);
    this.dot.update(Math.asin(Math.min(1, 1 / dist)), cam.fov, viewportH, lit);
  }

  dispose() {
    this.surface.geometry.dispose();
    this.atmo.geometry.dispose();
    this.surfMat.dispose();
    this.atmoMat.dispose();
    this.lut.dispose();
    for (const a of this.auroras) a.geometry.dispose();
    for (const m of this.auroraMat) m.dispose();
  }
}
