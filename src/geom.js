/**
 * Small geometry toolkit.
 *
 * Everything in the meadow — grass blades, petals, the mage herself — is built
 * from a handful of primitives that get baked (coloured, moved, merged) into
 * one geometry per thing, so each flower type can be drawn as a single
 * instanced mesh. three's BufferGeometryUtils would do the merging, but doing
 * it here keeps the vendored library list short.
 */

import * as THREE from 'three';

/** Paint a flat colour into a geometry's `color` attribute. */
export function tint(geometry, color, { top = null, axis = 'y' } = {}) {
  const c = new THREE.Color(color);
  const c2 = top ? new THREE.Color(top) : null;
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  let lo = Infinity;
  let hi = -Infinity;
  if (c2) {
    for (let i = 0; i < pos.count; i++) {
      const v = pos.getComponent(i, axis === 'y' ? 1 : axis === 'x' ? 0 : 2);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }

  const out = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    out.copy(c);
    if (c2) {
      const v = pos.getComponent(i, axis === 'y' ? 1 : axis === 'x' ? 0 : 2);
      out.lerp(c2, hi > lo ? (v - lo) / (hi - lo) : 0);
    }
    colors[i * 3] = out.r;
    colors[i * 3 + 1] = out.g;
    colors[i * 3 + 2] = out.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** Move/rotate/scale a geometry in place. Angles in radians. */
export function place(geometry, { pos, rot, scale } = {}) {
  if (scale !== undefined) {
    const s = typeof scale === 'number' ? [scale, scale, scale] : scale;
    geometry.scale(s[0], s[1], s[2]);
  }
  if (rot) {
    if (rot[0]) geometry.rotateX(rot[0]);
    if (rot[1]) geometry.rotateY(rot[1]);
    if (rot[2]) geometry.rotateZ(rot[2]);
  }
  if (pos) geometry.translate(pos[0], pos[1], pos[2]);
  return geometry;
}

/**
 * Mark vertices as "tintable": 1 means the per-flower instance colour applies,
 * 0 means the baked colour wins. Petals are tintable so one rose bush can hold
 * five shades of rose; stems and leaves are not, so they all stay green.
 */
export function mark(geometry, value = 1) {
  const n = geometry.attributes.position.count;
  const a = new Float32Array(n).fill(value);
  geometry.setAttribute('aTint', new THREE.BufferAttribute(a, 1));
  return geometry;
}

/**
 * Merge indexed geometries that share the same attribute set.
 * Any geometry without a `color` attribute gets a white one, so merged results
 * always work with `vertexColors: true`.
 */
export function merge(geometries) {
  const list = geometries.filter(Boolean);
  for (const g of list) {
    if (!g.index) {
      const n = g.attributes.position.count;
      g.setIndex(Array.from({ length: n }, (_, i) => i));
    }
    if (!g.attributes.color) tint(g, 0xffffff);
    if (!g.attributes.aTint) mark(g, 0);
    if (!g.attributes.uv) {
      const n = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    }
  }

  let vertices = 0;
  let indices = 0;
  for (const g of list) {
    vertices += g.attributes.position.count;
    indices += g.index.count;
  }

  const position = new Float32Array(vertices * 3);
  const normal = new Float32Array(vertices * 3);
  const color = new Float32Array(vertices * 3);
  const uv = new Float32Array(vertices * 2);
  const aTint = new Float32Array(vertices);
  const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);

  let vo = 0;
  let io = 0;
  for (const g of list) {
    const n = g.attributes.position.count;
    position.set(g.attributes.position.array.subarray(0, n * 3), vo * 3);
    normal.set(g.attributes.normal.array.subarray(0, n * 3), vo * 3);
    color.set(g.attributes.color.array.subarray(0, n * 3), vo * 3);
    uv.set(g.attributes.uv.array.subarray(0, n * 2), vo * 2);
    aTint.set(g.attributes.aTint.array.subarray(0, n), vo);
    for (let i = 0; i < g.index.count; i++) index[io + i] = g.index.getX(i) + vo;
    vo += n;
    io += g.index.count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  out.setAttribute('color', new THREE.BufferAttribute(color, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setAttribute('aTint', new THREE.BufferAttribute(aTint, 1));
  out.setIndex(new THREE.BufferAttribute(index, 1));
  return out;
}

/**
 * A single blade or petal: a tapered strip that curves over as it rises.
 * `bend` is how far the tip leans along +z, `segments` how smooth the curve is.
 */
export function strip({
  height = 1,
  width = 0.08,
  bend = 0.35,
  segments = 3,
  taper = 0.9,
  curl = 0,
} = {}) {
  const position = [];
  const normal = [];
  const uv = [];
  const index = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const y = Math.sin((t * Math.PI) / 2) * height;
    const z = bend * t * t;
    const w = (width / 2) * Math.pow(1 - t, taper) * (1 + 0.6 * Math.sin(t * Math.PI));
    const lift = curl * Math.sin(t * Math.PI);
    position.push(-w, y, z - lift, w, y, z - lift);
    const tilt = bend * 2 * t;
    const len = Math.hypot(1, tilt) || 1;
    normal.push(0, tilt / len, -1 / len, 0, tilt / len, -1 / len);
    uv.push(0, t, 1, t);
    if (i < segments) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** A ring of `count` strips around the origin — the shape of most blossoms. */
export function corolla(count, make, { radius = 0, pitch = 0, twist = 0 } = {}) {
  const parts = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + twist;
    const petal = make(i, count);
    place(petal, { rot: [pitch, 0, 0] });
    place(petal, { pos: [0, 0, radius] });
    place(petal, { rot: [0, a, 0] });
    parts.push(petal);
  }
  return merge(parts);
}

/** Deterministic pseudo-random: same seed, same meadow. */
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}
