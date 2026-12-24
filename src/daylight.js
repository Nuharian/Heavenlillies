/**
 * Four hours of the day, and the slow fade between them.
 *
 * Every flower in the meadow is cel-shaded by the same two lights, so changing
 * the light changes every bloom at once: lilies go peach at dawn, roses burn at
 * dusk, and at night the whole field turns blue except the starbells, which
 * keep their own glow and are the only thing you can really see.
 *
 * Nothing here knows about flowers. It moves a sun, two light colours, the sky
 * shader's uniforms, the fog and the bloom, and the rest follows.
 */

import * as THREE from 'three';

export const PRESETS = {
  dawn: {
    label: 'Dawn',
    note: 'low sun, long shadows, everything peach',
    zenith: 0x4f86c6,
    sky: 0xa8cbe4,
    haze: 0xfbd9c0,
    sunDir: [-0.66, 0.16, 0.73],
    sunColor: 0xffc79a,
    sunIntensity: 1.65,
    skyLight: 0xdce9ff,
    groundLight: 0x8a9668,
    hemiIntensity: 1.05,
    ambient: 0.33,
    fogNear: 80,
    fogFar: 420,
    cloud: 0xffd6c2,
    cloudBright: 0.8,
    cloudOpacity: 0.92,
    stars: 0.16,
    bloom: 0.78,
  },

  noon: {
    label: 'Noon',
    note: 'clear blue sky, true colours',
    zenith: 0x3f8fd4,
    sky: 0x8fc8ea,
    haze: 0xd6ecf7,
    sunDir: [-0.45, 0.62, 0.64],
    sunColor: 0xfff4e0,
    sunIntensity: 2.1,
    skyLight: 0xcfe9ff,
    groundLight: 0x6f9a52,
    hemiIntensity: 1.25,
    ambient: 0.35,
    fogNear: 95,
    fogFar: 420,
    cloud: 0xffffff,
    cloudBright: 0.78,
    cloudOpacity: 0.9,
    stars: 0,
    bloom: 0.58,
  },

  dusk: {
    label: 'Dusk',
    note: 'amber and violet, the magic glows harder',
    zenith: 0x3b4f8f,
    sky: 0xa87ba8,
    haze: 0xf9a978,
    sunDir: [0.74, 0.11, -0.66],
    sunColor: 0xff9d5c,
    sunIntensity: 1.75,
    skyLight: 0xc8a0d8,
    groundLight: 0x6a5a4a,
    hemiIntensity: 0.95,
    ambient: 0.3,
    fogNear: 70,
    fogFar: 400,
    cloud: 0xffb089,
    cloudBright: 0.85,
    cloudOpacity: 0.95,
    stars: 0.28,
    bloom: 0.92,
  },

  moonlight: {
    label: 'Moonlight',
    note: 'a blue field, and the starbells come into their own',
    zenith: 0x0a1733,
    sky: 0x1b3358,
    haze: 0x2f4c6d,
    sunDir: [0.34, 0.7, -0.63],
    sunColor: 0xaecbff,
    sunIntensity: 0.6,
    skyLight: 0x4a6aa0,
    groundLight: 0x1f3a2e,
    hemiIntensity: 0.6,
    ambient: 0.19,
    fogNear: 60,
    fogFar: 380,
    cloud: 0x7186a8,
    cloudBright: 0.5,
    cloudOpacity: 0.55,
    stars: 1,
    bloom: 1.3,
  },
};

export const PRESET_KEYS = Object.keys(PRESETS);

const COLOR_FIELDS = ['zenith', 'sky', 'haze', 'sunColor', 'skyLight', 'groundLight', 'cloud'];
const NUMBER_FIELDS = [
  'sunIntensity', 'hemiIntensity', 'ambient', 'fogNear', 'fogFar',
  'cloudBright', 'cloudOpacity', 'stars', 'bloom',
];

/** A mutable copy of a preset, used as the state we interpolate. */
function snapshot(preset) {
  const out = { sunDir: new THREE.Vector3(...preset.sunDir).normalize() };
  for (const f of COLOR_FIELDS) out[f] = new THREE.Color(preset[f]);
  for (const f of NUMBER_FIELDS) out[f] = preset[f];
  return out;
}

const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export class Daylight {
  /**
   * @param {object} refs  the things the light moves: the sky shader's
   *   uniforms, the sun and fill lights, the fog, the cloud material and the
   *   renderer (whose clear colour has to match the horizon).
   */
  constructor(refs, { start = 'noon', fadeS = 2.2 } = {}) {
    this.refs = refs;
    this.fadeS = fadeS;
    this.index = Math.max(PRESET_KEYS.indexOf(start), 0);
    this.key = PRESET_KEYS[this.index];

    this.current = snapshot(PRESETS[this.key]);
    this.from = snapshot(PRESETS[this.key]);
    this.to = snapshot(PRESETS[this.key]);
    this.k = 1;
    this.apply();
  }

  get label() {
    return PRESETS[this.key].label;
  }

  get note() {
    return PRESETS[this.key].note;
  }

  get bloom() {
    return this.current.bloom;
  }

  /** The direction the sun (or moon) is in — the shadow camera follows it. */
  get sunDir() {
    return this.current.sunDir;
  }

  set(key, { instant = false } = {}) {
    if (!PRESETS[key]) return null;
    this.key = key;
    this.index = PRESET_KEYS.indexOf(key);
    this.from = snapshot({
      // start the fade from wherever we actually are, not from the last preset
      ...PRESETS[key],
      sunDir: this.current.sunDir.toArray(),
    });
    for (const f of COLOR_FIELDS) this.from[f].copy(this.current[f]);
    for (const f of NUMBER_FIELDS) this.from[f] = this.current[f];
    this.to = snapshot(PRESETS[key]);
    this.k = instant ? 1 : 0;
    if (instant) this.apply();
    return PRESETS[key];
  }

  /** Step to the next hour: dawn → noon → dusk → moonlight → dawn. */
  cycle() {
    return this.set(PRESET_KEYS[(this.index + 1) % PRESET_KEYS.length]);
  }

  update(dt) {
    if (this.k >= 1) return;
    this.k = Math.min(this.k + dt / this.fadeS, 1);
    const t = easeInOut(this.k);

    for (const f of COLOR_FIELDS) this.current[f].copy(this.from[f]).lerp(this.to[f], t);
    for (const f of NUMBER_FIELDS) {
      this.current[f] = this.from[f] + (this.to[f] - this.from[f]) * t;
    }
    this.current.sunDir.copy(this.from.sunDir).lerp(this.to.sunDir, t).normalize();
    this.apply();
  }

  /** Push the current state out to everything that draws. */
  apply() {
    const c = this.current;
    const { sky, sun, hemi, ambient, fog, cloudMaterial, renderer } = this.refs;

    if (sky) {
      sky.uZenith.value.copy(c.zenith);
      sky.uSky.value.copy(c.sky);
      sky.uHaze.value.copy(c.haze);
      sky.uSunColor.value.copy(c.sunColor);
      sky.uSunDir.value.copy(c.sunDir);
      sky.uStars.value = c.stars;
      sky.uCloudTint.value.copy(c.cloud);
      sky.uCloudBright.value = c.cloudBright;
    }
    if (sun) {
      sun.color.copy(c.sunColor);
      sun.intensity = c.sunIntensity;
    }
    if (hemi) {
      hemi.color.copy(c.skyLight);
      hemi.groundColor.copy(c.groundLight);
      hemi.intensity = c.hemiIntensity;
    }
    if (ambient) ambient.intensity = c.ambient;
    if (fog) {
      fog.color.copy(c.haze);
      fog.near = c.fogNear;
      fog.far = c.fogFar;
    }
    if (cloudMaterial) {
      cloudMaterial.color.copy(c.cloud);
      cloudMaterial.opacity = c.cloudOpacity;
    }
    if (renderer) renderer.setClearColor(c.haze);
  }
}
