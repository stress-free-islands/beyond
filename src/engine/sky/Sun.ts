import * as THREE from 'three';

const VERT = /* glsl */ `
varying vec2 vQ;
uniform float uScale;
void main(){
  vQ = position.xy;
  // camera-facing quad placed at the mesh origin
  vec4 mv = modelViewMatrix * vec4(0., 0., 0., 1.);
  mv.xy += position.xy * uScale;
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
precision highp float;
varying vec2 vQ;
uniform vec3 uColor;
uniform float uDisc;      // disc radius as a fraction of the quad half-size
uniform float uIntensity;
uniform float uGlow;
uniform float uEdge;    // 1 well inside the frame, 0 as the disc leaves it
void main(){
  float r = length(vQ);
  if (r > 1.) discard;
  float edge = fwidth(r) * 1.5 + 1e-5;
  float disc = smoothstep(uDisc + edge, uDisc - edge, r);
  float x = r / uDisc;
  // corona: steep inverse falloff close in, a long faint skirt farther out
  float glow = 1. / (1. + x * x * .9) * .35 + exp(-x * .55) * .06 + exp(-x * .12) * .012;
  // faint asymmetric streaks, like a real lens
  float a = atan(vQ.y, vQ.x);
  float rays = .5 + .5 * cos(a * 6. + .4) * cos(a * 2. - 1.1);
  glow *= 1. + .35 * rays * exp(-x * .2);
  float fall = pow(1. - r, 2.2);
  vec3 col = uColor * (disc * 40. * uEdge + glow * uGlow * fall) * uIntensity;
  gl_FragColor = vec4(col, 1.);
}`;

export interface SunLook {
  /** angular radius of the disc in degrees */
  radiusDeg: number;
  intensity: number;
  glow: number;
  color: [number, number, number];
}

export class Sun {
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  readonly dir = new THREE.Vector3(1, 0, 0);
  private tmpV = new THREE.Vector3();
  private tmpQ = new THREE.Quaternion();
  look: SunLook = { radiusDeg: 0.35, intensity: 1, glow: 1, color: [1, 0.96, 0.9] };

  constructor() {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uScale: { value: 1 },
        uDisc: { value: 0.02 },
        uColor: { value: new THREE.Color(1, 0.96, 0.9) },
        uIntensity: { value: 1 },
        uGlow: { value: 1 },
        uEdge: { value: 1 },
      },
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -900;
  }

  update(camera: THREE.PerspectiveCamera) {
    const visible = this.look.intensity > 0.001;
    this.mesh.visible = visible;
    if (!visible) return;
    const dist = camera.far * 0.8;
    this.mesh.position.copy(camera.position).addScaledVector(this.dir, dist);
    // the quad spans a fixed 30x the disc radius, capped so a tiny far sun still has a visible skirt
    const discRad = THREE.MathUtils.degToRad(this.look.radiusDeg);
    const quadRad = Math.max(discRad * 36, THREE.MathUtils.degToRad(7));
    this.mat.uniforms.uScale.value = Math.tan(quadRad) * dist;
    this.mat.uniforms.uDisc.value = discRad / quadRad;
    this.mat.uniforms.uIntensity.value = this.look.intensity;
    this.mat.uniforms.uGlow.value = this.look.glow;
    (this.mat.uniforms.uColor.value as THREE.Color).setRGB(...this.look.color);
    // The bloom around the Sun is made from the pixels of its disc, so it would switch on and off
    // in a fraction of a second as the disc crosses the edge of the frame. Easing the disc's energy
    // down towards the edge turns that into a slow swell. The disc stays white until the very end:
    // it is forty times brighter than the display can show.
    const v = this.tmpV.copy(this.dir).applyQuaternion(this.tmpQ.copy(camera.quaternion).invert());
    let edge = 0;
    if (v.z < 0) {
      const ty = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
      const m = Math.max(Math.abs(v.x / -v.z) / (ty * camera.aspect), Math.abs(v.y / -v.z) / ty);
      edge = 1 - THREE.MathUtils.smoothstep(m, 0.7, 1.03);
    }
    this.mat.uniforms.uEdge.value = edge * edge;
  }
}
