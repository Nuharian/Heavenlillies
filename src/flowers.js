/**
 * Six kinds of bloom, built to the shape of the real thing: a lily has six
 * recurved tepals and long stamens, a rose spirals in three whorls, lavender
 * is a spike of tiny florets, forget-me-nots grow in a cyme of five-petalled
 * flowers with a yellow eye, a sunflower is two rows of ray florets round a
 * domed disc. The starbell is invented — it is the one that glows.
 *
 * Each species is baked into one geometry and drawn as a single InstancedMesh,
 * so a few thousand flowers cost a handful of draw calls. Petal vertices are
 * marked tintable (see geom.mark), which is what lets one cast of a spell put
 * five different colours of rose in the same patch.
 */

import * as THREE from 'three';
import { corolla, mark, merge, place, rng, strip, tint } from './geom.js';
import { plantMaterial } from './toon.js';

const STEM_GREEN = 0x4e8c52;
const STEM_DEEP = 0x2f6b3d;
const LEAF_GREEN = 0x5fa05a;
const SAGE = 0x8fae84;

/** A stem with a couple of leaves. Shared by most species. */
function stalk({ height = 1, thickness = 0.012, lean = 0.05, leaves = 2, leafSize = 0.2, color = STEM_GREEN } = {}) {
  const parts = [];
  const stem = new THREE.CylinderGeometry(thickness * 0.7, thickness, height, 5, 1);
  place(stem, { pos: [0, height / 2, 0] });
  parts.push(tint(stem, color, { top: STEM_DEEP }));

  for (let i = 0; i < leaves; i++) {
    const at = height * (0.18 + 0.3 * i);
    const leaf = strip({ height: leafSize, width: leafSize * 0.45, bend: leafSize * 0.5, segments: 2, taper: 0.7 });
    place(leaf, { rot: [1.1, 0, 0] });
    place(leaf, { pos: [0, at, 0], rot: [0, i * 2.4 + 0.7, 0] });
    parts.push(tint(leaf, LEAF_GREEN, { top: STEM_GREEN }));
  }
  if (lean) place(parts[0], {});
  return parts;
}

// --------------------------------------------------------------- the species

/** Lily: six recurved tepals, six stamens, one nodding bloom on a long stem. */
function buildLily() {
  const height = 0.78;
  const parts = stalk({ height, thickness: 0.014, leaves: 3, leafSize: 0.26 });

  const petals = corolla(6, (i) => {
    const p = strip({ height: 0.3, width: 0.13, bend: -0.17, segments: 4, taper: 0.55, curl: 0.05 });
    place(p, { rot: [i % 2 ? -0.1 : 0, 0, 0] });
    return mark(p, 1);
  }, { pitch: 1.15, radius: 0.025, twist: 0.26 });
  place(petals, { pos: [0, height, 0] });
  parts.push(tint(petals, 0xffffff, { top: 0xfff4f6 }));

  const stamens = corolla(6, () => {
    const s = new THREE.CylinderGeometry(0.004, 0.004, 0.17, 3);
    place(s, { pos: [0, 0.085, 0], rot: [0.55, 0, 0] });
    const anther = new THREE.BoxGeometry(0.014, 0.038, 0.012);
    place(anther, { pos: [0, 0.155, 0.075], rot: [0.55, 0, 0] });
    return merge([tint(s, 0xe8edd8), tint(anther, 0xc8873f)]);
  }, { twist: 0.4 });
  place(stamens, { pos: [0, height + 0.01, 0] });
  parts.push(stamens);

  return merge(parts);
}

/** Rose: three whorls of cupped petals, tightest at the centre. */
function buildRose() {
  const height = 0.46;
  const parts = stalk({ height, thickness: 0.016, leaves: 2, leafSize: 0.22, color: 0x4a7a46 });

  const whorl = (count, size, pitch, twist, curl) =>
    corolla(count, () => {
      const p = strip({ height: size, width: size * 0.95, bend: -size * 0.45, segments: 3, taper: 0.35, curl });
      return mark(p, 1);
    }, { pitch, radius: size * 0.13, twist });

  const outer = whorl(5, 0.15, 1.45, 0, 0.03);
  const mid = whorl(5, 0.125, 1.0, 0.63, 0.045);
  const inner = whorl(5, 0.1, 0.55, 1.26, 0.05);
  const core = whorl(3, 0.07, 0.2, 0.3, 0.04);
  place(mid, { pos: [0, 0.018, 0] });
  place(inner, { pos: [0, 0.034, 0] });
  place(core, { pos: [0, 0.046, 0] });

  const bloom = merge([outer, mid, inner, core]);
  place(bloom, { pos: [0, height, 0] });
  parts.push(tint(bloom, 0xffffff, { top: 0xfff0f0 }));

  const sepals = corolla(5, () => {
    const s = strip({ height: 0.07, width: 0.03, bend: 0.05, segments: 2 });
    return s;
  }, { pitch: 2.4, radius: 0.02 });
  place(sepals, { pos: [0, height - 0.005, 0] });
  parts.push(tint(sepals, 0x4a7a46));

  return merge(parts);
}

/** Lavender: a square stalk topped by a spike of tiny paired florets. */
function buildLavender() {
  const height = 0.72;
  const parts = stalk({ height: height * 0.72, thickness: 0.009, leaves: 2, leafSize: 0.16, color: SAGE });

  const random = rng(7);
  const spike = [];
  const spikeBase = height * 0.72;
  const spikeLength = height * 0.3;
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const y = spikeBase + t * spikeLength;
    const r = 0.022 * (1 - t * 0.55);
    for (let k = 0; k < 2; k++) {
      const a = t * 7.2 + k * Math.PI + random() * 0.3;
      const floret = new THREE.BoxGeometry(0.03, 0.022, 0.018);
      place(floret, { rot: [0.3, 0, 0] });
      place(floret, { pos: [Math.cos(a) * r, y, Math.sin(a) * r], rot: [0, -a, 0] });
      spike.push(mark(floret, 1));
    }
  }
  const stem = new THREE.CylinderGeometry(0.006, 0.008, spikeLength + 0.05, 4);
  place(stem, { pos: [0, spikeBase + spikeLength / 2, 0] });
  spike.push(tint(stem, SAGE));
  parts.push(tint(merge(spike), 0xffffff));

  return merge(parts);
}

/** Forget-me-not: a low cyme of five-petalled flowers with a yellow eye. */
function buildForgetMeNot() {
  const random = rng(31);
  const parts = [];
  const clusterHeight = 0.2;

  for (let i = 0; i < 9; i++) {
    const a = i * 2.39996;
    const r = 0.055 * Math.sqrt(i / 9) + 0.01;
    const y = clusterHeight - 0.045 * (i / 9) + random() * 0.02;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;

    const petals = corolla(5, () => {
      const p = strip({ height: 0.035, width: 0.03, bend: -0.004, segments: 2, taper: 0.3 });
      return mark(p, 1);
    }, { pitch: 1.5, radius: 0.012, twist: random() * 1.2 });
    const eye = new THREE.CircleGeometry(0.009, 6);
    place(eye, { rot: [-Math.PI / 2, 0, 0], pos: [0, 0.002, 0] });

    const flower = merge([tint(petals, 0xffffff), tint(eye, 0xf6d26a)]);
    place(flower, { pos: [x, y, z], rot: [random() * 0.25, random() * 3, 0] });
    parts.push(flower);

    const stem = new THREE.CylinderGeometry(0.004, 0.005, y, 4);
    place(stem, { pos: [x * 0.55, y / 2, z * 0.55] });
    parts.push(tint(stem, 0x5f8f5a));
  }

  for (let i = 0; i < 3; i++) {
    const leaf = strip({ height: 0.1, width: 0.05, bend: 0.06, segments: 2, taper: 0.5 });
    place(leaf, { rot: [1.35, 0, 0] });
    place(leaf, { pos: [0, 0.015, 0], rot: [0, i * 2.1, 0] });
    parts.push(tint(leaf, 0x5f8f5a, { top: LEAF_GREEN }));
  }
  return merge(parts);
}

/** Sunflower: two rows of ray florets around a domed disc, on a stout stem. */
function buildSunflower() {
  const height = 1.15;
  const parts = [];

  const stem = new THREE.CylinderGeometry(0.018, 0.028, height, 6, 1);
  place(stem, { pos: [0, height / 2, 0] });
  parts.push(tint(stem, 0x55893f, { top: 0x3e7035 }));

  for (let i = 0; i < 3; i++) {
    const leaf = strip({ height: 0.3, width: 0.26, bend: 0.14, segments: 3, taper: 0.45 });
    place(leaf, { rot: [1.15, 0, 0] });
    place(leaf, { pos: [0, height * (0.25 + i * 0.2), 0], rot: [0, i * 2.3, 0] });
    parts.push(tint(leaf, 0x558f42, { top: 0x74a84c }));
  }

  const rays = (count, size, pitch, twist) =>
    corolla(count, () => {
      const p = strip({ height: size, width: size * 0.3, bend: -size * 0.12, segments: 3, taper: 0.45 });
      return mark(p, 1);
    }, { pitch, radius: 0.07, twist });
  const bloom = merge([
    tint(rays(13, 0.2, 1.42, 0), 0xffffff),
    tint(rays(13, 0.165, 1.2, 0.24), 0xfffbf0),
  ]);

  const disc = new THREE.SphereGeometry(0.085, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2);
  place(disc, { scale: [1, 0.42, 1] });
  const discBack = new THREE.CircleGeometry(0.085, 10);
  place(discBack, { rot: [Math.PI / 2, 0, 0] });

  const head = merge([bloom, tint(disc, 0x6b4a2a, { top: 0x4a3018 }), tint(discBack, 0x5c3f24)]);
  // Sunflowers face the sun, not the sky.
  place(head, { rot: [-0.5, 0, 0], pos: [0, height, 0] });
  parts.push(head);

  return merge(parts);
}

/** Starbell: invented. Nodding bells on an arched stalk, lit from inside. */
function buildStarbell() {
  const height = 0.6;
  const parts = stalk({ height, thickness: 0.01, leaves: 2, leafSize: 0.18, color: 0x4e7f73 });
  const random = rng(5);

  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    const y = height * (0.45 + t * 0.55);
    const a = t * 5.4 + random() * 0.4;
    const r = 0.055 + t * 0.02;

    const bell = corolla(6, () => {
      const p = strip({ height: 0.07, width: 0.035, bend: 0.03, segments: 3, taper: 0.5, curl: -0.012 });
      return mark(p, 1);
    }, { pitch: 2.75, radius: 0.016 });
    const cap = new THREE.SphereGeometry(0.022, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);
    const flower = merge([tint(bell, 0xffffff), mark(tint(cap, 0xeafcff), 1)]);
    place(flower, { pos: [Math.cos(a) * r, y, Math.sin(a) * r], rot: [0.25, 0, 0] });
    parts.push(flower);

    const pedicel = new THREE.CylinderGeometry(0.004, 0.004, r, 3);
    place(pedicel, { rot: [0, 0, Math.PI / 2 - 0.5] });
    place(pedicel, { pos: [Math.cos(a) * r * 0.5, y + 0.03, Math.sin(a) * r * 0.5], rot: [0, -a, 0] });
    parts.push(tint(pedicel, 0x4e7f73));
  }
  return merge(parts);
}

// ------------------------------------------------------------------ registry

/**
 * Palettes are the real colour range of each species, so a single cast can
 * scatter five shades and still look like one kind of flower.
 */
export const SPECIES = {
  lily: {
    label: 'Lily',
    spell: 'Lilienfeld',
    gloss: 'a drift of lilies',
    sigil: '🤏',
    glow: 0xfff0f6,
    build: buildLily,
    scale: [0.85, 1.25],
    palette: [0xffffff, 0xfdeef2, 0xf7cdd8, 0xf0a9bd, 0xffe0bc, 0xfff6cd],
  },
  rose: {
    label: 'Rose',
    spell: 'Rosengarten',
    gloss: 'a ring of roses',
    sigil: '✌️',
    glow: 0xff9aae,
    build: buildRose,
    scale: [0.8, 1.2],
    palette: [0xc0304a, 0xe4536b, 0xf490a4, 0xfbc9d2, 0xfff2e2, 0xf6d06a, 0xe8927a],
  },
  lavender: {
    label: 'Lavender',
    spell: 'Lavendelmeer',
    gloss: 'a sweep of lavender',
    sigil: '3️⃣',
    glow: 0xb79ae8,
    build: buildLavender,
    scale: [0.9, 1.3],
    palette: [0x8f6fd4, 0xa47fe0, 0x7c5cc0, 0xc3a8ec, 0xe6dcf7, 0x6d4fae],
  },
  forgetmenot: {
    label: 'Forget-me-not',
    spell: 'Vergissmeinnicht',
    gloss: 'small blue stars where you point',
    sigil: '☝️',
    glow: 0x9ad2ff,
    build: buildForgetMeNot,
    scale: [0.9, 1.4],
    palette: [0x6fb6ef, 0x92cdf7, 0x5a9ddd, 0xc5e4fb, 0xf2d7e8, 0xffffff],
  },
  sunflower: {
    label: 'Sunflower',
    spell: 'Sonnenblume',
    gloss: 'tall faces that follow the sun',
    sigil: '👍',
    glow: 0xffd45e,
    build: buildSunflower,
    scale: [0.8, 1.15],
    palette: [0xf7c42e, 0xffd95c, 0xf0a81e, 0xfae27a, 0xe08a2a],
  },
  starbell: {
    label: 'Starbell',
    spell: 'Sternenglocke',
    gloss: 'bells that keep a little light',
    sigil: '🤘',
    glow: 0x9ff2ff,
    build: buildStarbell,
    scale: [0.9, 1.3],
    emissive: 0x2b6f82,
    palette: [0xd8fbff, 0xa9eefb, 0xffffff, 0xcfd9ff, 0xbdf3e4],
  },
};

export const SPECIES_KEYS = Object.keys(SPECIES);

// ------------------------------------------------------------------ the field

const EASE = {
  // Stem shoots up first...
  rise: (t) => 1 - Math.pow(1 - t, 3),
  // ...then the bloom opens with a small overshoot, the way a bud unfurls.
  open: (t) => {
    const c = 1.9;
    const u = t - 1;
    return 1 + (c + 1) * u * u * u + c * u * u;
  },
};

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _c = new THREE.Color();

/**
 * Every planted flower in the meadow.
 *
 * Growth is animated on the CPU only while a flower is opening (a second or
 * so); once it is grown its matrix is written one last time and left alone.
 */
export class FlowerField {
  constructor(scene, { groundHeight, capacity = 900 } = {}) {
    this.groundHeight = groundHeight || (() => 0);
    this.capacity = capacity;
    this.meshes = {};
    this.records = {};
    this.live = {};
    this.total = 0;
    this.random = rng(1337);

    for (const [key, species] of Object.entries(SPECIES)) {
      const geometry = species.build();
      const material = plantMaterial({
        sway: key === 'sunflower' ? 0.035 : 0.055,
        stiff: key === 'sunflower' ? 2.1 : 1.35,
        emissive: species.emissive || 0x000000,
        emissiveIntensity: species.emissive ? 0.9 : 1,
      });
      const mesh = new THREE.InstancedMesh(geometry, material, capacity);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.name = `flowers:${key}`;
      // instanceColor carries the per-flower petal colour.
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      scene.add(mesh);

      this.meshes[key] = mesh;
      this.records[key] = [];
      this.live[key] = 0;
    }
  }

  /**
   * Plant one bloom.
   * `delay` staggers a cast so a patch opens as a wave instead of all at once.
   */
  plant(key, x, z, { scale = 1, delay = 0, color = null, now = 0 } = {}) {
    const species = SPECIES[key];
    if (!species) return null;
    const list = this.records[key];
    const mesh = this.meshes[key];

    let slot;
    if (list.length < this.capacity) {
      slot = list.length;
      list.push(null);
      mesh.count = list.length;
    } else {
      // Full: take the oldest flower's slot.
      let oldest = 0;
      for (let i = 1; i < list.length; i++) {
        if (list[i] && list[i].born < list[oldest].born) oldest = i;
      }
      slot = oldest;
      this.total--;
    }

    const [lo, hi] = species.scale;
    const size = scale * (lo + this.random() * (hi - lo));
    const hue = color !== null ? color : species.palette[(this.random() * species.palette.length) | 0];

    const record = {
      slot,
      x,
      z,
      y: this.groundHeight(x, z),
      yaw: this.random() * Math.PI * 2,
      tiltX: (this.random() - 0.5) * 0.16,
      tiltZ: (this.random() - 0.5) * 0.16,
      size,
      born: now + delay,
      duration: 0.65 + this.random() * 0.5,
      state: 'growing',
      color: hue,
    };
    list[slot] = record;

    _c.set(hue);
    mesh.instanceColor.setXYZ(slot, _c.r, _c.g, _c.b);
    mesh.instanceColor.needsUpdate = true;
    this._write(mesh, record, 0);
    this.total++;
    return record;
  }

  _write(mesh, record, grow) {
    const open = grow <= 0 ? 0 : EASE.open(Math.min(Math.max((grow - 0.3) / 0.7, 0), 1));
    const rise = EASE.rise(Math.min(grow / 0.75, 1));
    _p.set(record.x, record.y, record.z);
    _e.set(record.tiltX * rise, record.yaw, record.tiltZ * rise);
    _q.setFromEuler(_e);
    _s.set(record.size * open, record.size * rise, record.size * open);
    _m.compose(_p, _q, _s);
    mesh.setMatrixAt(record.slot, _m);
  }

  /** Fade out every flower within `radius` of a point. Returns how many. */
  wither(x, z, radius, now) {
    let hit = 0;
    for (const key of SPECIES_KEYS) {
      for (const record of this.records[key]) {
        if (!record || record.state === 'withering') continue;
        const dx = record.x - x;
        const dz = record.z - z;
        if (dx * dx + dz * dz <= radius * radius) {
          record.state = 'withering';
          record.born = now;
          record.duration = 0.45;
          record.from = record.grown ?? 1;
          hit++;
        }
      }
    }
    return hit;
  }

  clear(now) {
    return this.wither(0, 0, 1e6, now);
  }

  /**
   * Put one of every species in front of the camera, fully grown, so each
   * species' shader is not merely compiled but actually rasterised during the
   * warm-up rather than on the player's first cast. The title card covers all
   * of this; follow it with `reset()` once the warm-up frames are done.
   *
   * They are born ten seconds in the past so they open instantly: a bloom
   * caught mid-growth is scaled to nothing and covers no pixels.
   */
  prewarm() {
    SPECIES_KEYS.forEach((key, i) => {
      const angle = (i / SPECIES_KEYS.length) * Math.PI * 2;
      this.plant(key, Math.cos(angle) * 2.4, Math.sin(angle) * 2.4 - 3, { now: -10 });
    });
  }

  /** Forget every bloom at once, with none of the wither animation. */
  reset() {
    for (const key of SPECIES_KEYS) {
      this.records[key].length = 0;
      this.meshes[key].count = 0;
      this.live[key] = 0;
    }
    this.total = 0;
  }

  /** Nearest grown flower's colour, used to tint the wither effect. */
  colorNear(x, z, radius) {
    for (const key of SPECIES_KEYS) {
      for (const record of this.records[key]) {
        if (!record) continue;
        const dx = record.x - x;
        const dz = record.z - z;
        if (dx * dx + dz * dz <= radius * radius) return record.color;
      }
    }
    return null;
  }

  update(now) {
    for (const key of SPECIES_KEYS) {
      const mesh = this.meshes[key];
      const list = this.records[key];
      let touched = false;

      for (let i = 0; i < list.length; i++) {
        const record = list[i];
        if (!record || record.state === 'idle') continue;

        const t = (now - record.born) / record.duration;
        if (record.state === 'growing') {
          if (t < 0) continue; // still waiting its turn in the wave
          const grow = Math.min(t, 1);
          this._write(mesh, record, grow);
          record.grown = grow;
          touched = true;
          if (t >= 1) record.state = 'idle';
        } else if (record.state === 'withering') {
          const k = Math.max(1 - t, 0);
          this._write(mesh, record, k * k);
          touched = true;
          if (t >= 1) {
            list[i] = null;
            this.total--;
          }
        }
      }
      if (touched) mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
