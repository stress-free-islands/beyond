import * as THREE from 'three';
import type { BodyAnchor, Locale } from '../locales/Locale';

/** Camera state while orbiting a body. Everything is a plain number so it can be splined and tweened. */
export interface OrbitState {
  /** distance from the body's centre, in body radii */
  dist: number;
  /** position over the body in the locale frame (degrees); lon 0 faces the sun */
  lon: number;
  lat: number;
  /** rotation about the view axis before tilting: picks which way along the horizon we look */
  heading: number;
  /** look-up angle in "limb units": 0 = straight at the body's centre, 1 = at its horizon */
  tilt: number;
  pan: number;
  /** where the body's centre sits on screen, in NDC (-1..1); for composing wide shots */
  fx: number;
  fy: number;
  roll: number;
  fov: number;
  /** locale-specific parameter */
  p: number;
}

/** Camera state while floating over a surface. */
export interface GroundState {
  x: number;
  z: number;
  /** height above the terrain, metres */
  h: number;
  /** azimuth of the view direction, degrees (same convention as lon) */
  yaw: number;
  pitch: number;
  roll: number;
  fov: number;
  p: number;
}

export interface Pose {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  fov: number;
}

export const ORBIT_DEFAULT: OrbitState = { dist: 3, lon: 30, lat: 10, heading: 0, tilt: 0, pan: 0, fx: 0, fy: 0, roll: 0, fov: 45, p: 0 };
export const GROUND_DEFAULT: GroundState = { x: 0, z: 0, h: 2.2, yaw: 0, pitch: 0, roll: 0, fov: 55, p: 0 };
export const ORBIT_FIELDS = Object.keys(ORBIT_DEFAULT) as (keyof OrbitState)[];
export const GROUND_FIELDS = Object.keys(GROUND_DEFAULT) as (keyof GroundState)[];

export const makePose = (): Pose => ({ pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 45 });
export const copyPose = (dst: Pose, src: Pose) => {
  dst.pos.copy(src.pos);
  dst.quat.copy(src.quat);
  dst.fov = src.fov;
  return dst;
};
export const mixPose = (out: Pose, a: Pose, b: Pose, t: number) => {
  out.pos.lerpVectors(a.pos, b.pos, t);
  out.quat.slerpQuaternions(a.quat, b.quat, t);
  out.fov = a.fov + (b.fov - a.fov) * t;
  return out;
};

const D2R = Math.PI / 180;
const Y = new THREE.Vector3(0, 1, 0);
const dir = new THREE.Vector3(), f = new THREE.Vector3(), up = new THREE.Vector3(), right = new THREE.Vector3(), tmp = new THREE.Vector3();
const m = new THREE.Matrix4();
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
const X_AXIS = new THREE.Vector3(1, 0, 0), Z_AXIS = new THREE.Vector3(0, 0, 1), NEG_Z = new THREE.Vector3(0, 0, -1);

export function orbitPose(s: OrbitState, a: BodyAnchor, aspect: number, out: Pose): Pose {
  const lon = s.lon * D2R, lat = THREE.MathUtils.clamp(s.lat, -86, 86) * D2R;
  dir.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon));
  out.pos.copy(a.position).addScaledVector(dir, s.dist * a.radius);
  f.copy(dir).negate();
  // north-up frame looking at the body
  up.copy(Y).addScaledVector(f, -Y.dot(f)).normalize();
  right.crossVectors(f, up);
  const h = s.heading * D2R;
  if (h !== 0) {
    tmp.copy(up).multiplyScalar(Math.cos(h)).addScaledVector(right, Math.sin(h));
    up.copy(tmp);
    right.crossVectors(f, up);
  }
  m.makeBasis(right, up, tmp.copy(f).negate());
  out.quat.setFromRotationMatrix(m);

  const limb = Math.asin(Math.min(1, 1 / Math.max(s.dist, 1)));
  if (s.tilt !== 0) out.quat.multiply(q1.setFromAxisAngle(X_AXIS, s.tilt * limb));
  if (s.pan !== 0) out.quat.multiply(q1.setFromAxisAngle(Y, -s.pan * limb));
  if (s.fx !== 0 || s.fy !== 0) {
    // rotate so the body lands at NDC (fx, fy) instead of the centre
    const ty = Math.tan((s.fov * D2R) / 2), tx = ty * aspect;
    tmp.set(s.fx * tx, s.fy * ty, -1).normalize();
    out.quat.multiply(q2.setFromUnitVectors(tmp, NEG_Z));
  }
  if (s.roll !== 0) out.quat.multiply(q1.setFromAxisAngle(Z_AXIS, s.roll * D2R));
  out.fov = s.fov;
  return out;
}

export function groundPose(s: GroundState, locale: Locale, groundY: number, out: Pose): Pose {
  out.pos.set(s.x, groundY + s.h, s.z);
  const yaw = s.yaw * D2R, pitch = THREE.MathUtils.clamp(s.pitch, -80, 80) * D2R;
  f.set(Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw));
  right.crossVectors(f, Y).normalize();
  up.crossVectors(right, f);
  m.makeBasis(right, up, tmp.copy(f).negate());
  out.quat.setFromRotationMatrix(m);
  if (s.roll !== 0) out.quat.multiply(q1.setFromAxisAngle(Z_AXIS, s.roll * D2R));
  out.fov = s.fov;
  return out;
}

/** Critically damped spring toward a target (after Unity's SmoothDamp). `vel` is a one-element state array. */
export function smoothDamp(current: number, target: number, vel: { v: number }, smoothTime: number, dt: number): number {
  const omega = 2 / Math.max(smoothTime, 1e-4);
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = current - target;
  const temp = (vel.v + omega * change) * dt;
  vel.v = (vel.v - omega * temp) * exp;
  return target + (change + temp) * exp;
}

export const smoother = (t: number) => {
  t = Math.min(Math.max(t, 0), 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
