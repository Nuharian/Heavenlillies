/**
 * Four seasons over the meadow.
 *
 * Where daylight.js moves the sun, this moves the ground: the grass and soil
 * take a tint, the canopies change colour, snow settles on whatever faces the
 * sky, and the thing drifting through the air becomes blossom, pollen, falling
 * leaves or snow.
 *
 * The flowers themselves are deliberately left alone. Their colours are the
 * whole point of the game, and a rose washed autumn-orange stops being a rose.
 * They simply bloom in whatever weather you put them in — which is why a field
 * of lilies in deep snow is worth seeing.
 */

import * as THREE from 'three';
import { season } from './toon.js';

export const SEASONS = {
  spring: {
    label: 'Spring',
    note: 'new green, and blossom on the air',
    tint: 0xdcf7bb,
    snow: 0,
    canopy: 0x7ec267,
    air: {
      color: 0xffd0e4,
      spread: 0.1,
      size: [0.055, 0.075],
      fall: [0.2, 0.45],
      swirl: 1.15,
      drift: 0.4,
      petal: true,
    },
  },

  summer: {
    label: 'Summer',
    note: 'deep green, still and warm',
    tint: 0xffffff,
    snow: 0,
    canopy: 0x3f7d44,
    air: {
      color: 0xfff0b0,
      spread: 0.06,
      size: [0.03, 0.05],
      fall: [0.04, 0.16],
      swirl: 0.5,
      drift: 0.22,
      petal: false,
    },
  },

  autumn: {
    label: 'Autumn',
    note: 'ochre grass, and leaves coming down',
    tint: 0xffd49a,
    snow: 0,
    canopy: 0xd8803a,
    air: {
      color: 0xe89a4a,
      spread: 0.14,
      size: [0.07, 0.1],
      fall: [0.5, 1.0],
      swirl: 2.1,
      drift: 0.7,
      petal: true,
    },
  },

  winter: {
    label: 'Winter',
    note: 'snow over everything, and the flowers go on anyway',
    tint: 0xdbe6f2,
    snow: 0.86,
    canopy: 0x9fb3c4,
    air: {
      color: 0xffffff,
      spread: 0.05,
      size: [0.04, 0.085],
      fall: [0.25, 0.6],
      swirl: 1.5,
      drift: 0.3,
      petal: false,
    },
  },
};

export const SEASON_KEYS = Object.keys(SEASONS);

const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export class Seasons {
  /**
   * @param {object} refs  canopyMaterials (the tree leaves) and effects (which
   *   owns whatever is drifting through the air).
   */
  constructor({ canopyMaterials = [], effects = null } = {}, { start = 'summer', fadeS = 1.8 } = {}) {
    this.canopyMaterials = canopyMaterials;
    this.effects = effects;
    this.fadeS = fadeS;

    // Each canopy keeps its own shade, so they do not all turn the same orange.
    this.canopyBase = canopyMaterials.map((m) => m.color.clone());
    this.canopyScratch = new THREE.Color();

    this.index = Math.max(SEASON_KEYS.indexOf(start), 0);
    this.key = SEASON_KEYS[this.index];

    this.fromTint = new THREE.Color(SEASONS[this.key].tint);
    this.toTint = new THREE.Color(SEASONS[this.key].tint);
    this.fromSnow = SEASONS[this.key].snow;
    this.toSnow = SEASONS[this.key].snow;
    this.fromCanopy = new THREE.Color(SEASONS[this.key].canopy);
    this.toCanopy = new THREE.Color(SEASONS[this.key].canopy);
    this.k = 1;

    this.apply(1);
    this.effects?.setAmbient(SEASONS[this.key].air);
  }

  get label() {
    return SEASONS[this.key].label;
  }

  get note() {
    return SEASONS[this.key].note;
  }

  set(key, { instant = false } = {}) {
    const next = SEASONS[key];
    if (!next) return null;

    this.fromTint.copy(season.tint.value);
    this.fromSnow = season.snow.value;
    this.fromCanopy.copy(this.currentCanopy || this.fromCanopy);

    this.key = key;
    this.index = SEASON_KEYS.indexOf(key);
    this.toTint.set(next.tint);
    this.toSnow = next.snow;
    this.toCanopy.set(next.canopy);
    this.k = instant ? 1 : 0;

    // What is in the air changes at once — a leaf does not fade into a snowflake.
    this.effects?.setAmbient(next.air);
    if (instant) this.apply(1);
    return next;
  }

  /** spring → summer → autumn → winter → spring. */
  cycle() {
    return this.set(SEASON_KEYS[(this.index + 1) % SEASON_KEYS.length]);
  }

  update(dt) {
    if (this.k >= 1) return;
    this.k = Math.min(this.k + dt / this.fadeS, 1);
    this.apply(easeInOut(this.k));
  }

  apply(t) {
    season.tint.value.copy(this.fromTint).lerp(this.toTint, t);
    season.snow.value = this.fromSnow + (this.toSnow - this.fromSnow) * t;

    this.currentCanopy = (this.currentCanopy || new THREE.Color()).copy(this.fromCanopy).lerp(this.toCanopy, t);

    // Shift each canopy towards the season's colour, keeping its own variation.
    for (let i = 0; i < this.canopyMaterials.length; i++) {
      const base = this.canopyBase[i];
      this.canopyScratch.copy(this.currentCanopy);
      // nudge by how this tree differed from the summer average
      this.canopyScratch.r *= 0.82 + base.r * 0.5;
      this.canopyScratch.g *= 0.82 + base.g * 0.42;
      this.canopyScratch.b *= 0.82 + base.b * 0.6;
      this.canopyMaterials[i].color.copy(this.canopyScratch);
    }
  }
}
