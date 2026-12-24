/**
 * The spellbook: what each gesture does to the meadow.
 *
 * A cast is a little sequence rather than a single event, because that is what
 * makes it read as magic — the rune circle opens, light leaves the crystal and
 * travels to the ground, and only when it lands do the flowers start to grow,
 * one after another, each with its own puff of sparks. Every cast plants a
 * handful of blooms in several colours of that species at once.
 */

import * as THREE from 'three';
import { SPECIES, SPECIES_KEYS } from './flowers.js';

const _v = new THREE.Vector3();

/**
 * pose   — the hand shape from hand.js that casts it
 * shape  — how the blooms are laid out
 * hue    — the colour of the light; the flowers take their own palette
 */
export const SPELLS = {
  forgetmenot: {
    key: 'forgetmenot',
    pose: 'point',
    sigil: '☝️',
    name: 'Vergissmeinnicht',
    gloss: 'forget-me-nots, where you point',
    species: 'forgetmenot',
    hue: 0x8fd0ff,
    shape: 'cluster',
    radius: 1.1,
    count: [5, 8],
    cooldown: 0.22,
    circle: 1.5,
  },
  lily: {
    key: 'lily',
    pose: 'peace',
    sigil: '✌️',
    name: 'Lilienfeld',
    gloss: 'a wide patch of lilies where you aim',
    species: 'lily',
    hue: 0xffd9e6,
    shape: 'patch',
    radius: 2.2,
    count: [7, 11],
    cooldown: 0.3,
    circle: 2.6,
  },
  rose: {
    key: 'rose',
    pose: 'horns',
    sigil: '🤘',
    name: 'Rosengarten',
    gloss: 'a ring of roses around the mark',
    species: 'rose',
    hue: 0xff95ab,
    shape: 'ring',
    radius: 2.9,
    count: [11, 15],
    cooldown: 0.35,
    circle: 3.2,
  },
  lavender: {
    key: 'lavender',
    pose: 'three',
    sigil: '3️⃣',
    name: 'Lavendelmeer',
    gloss: 'a sweep of lavender away from you',
    species: 'lavender',
    hue: 0xb79ae8,
    shape: 'band',
    radius: 2.4,
    count: [16, 22],
    cooldown: 0.4,
    circle: 2.2,
  },
  sunflower: {
    key: 'sunflower',
    pose: 'thumbs_up',
    sigil: '👍',
    name: 'Sonnenblume',
    gloss: 'tall sunflowers, while you hold',
    species: 'sunflower',
    hue: 0xffd45e,
    shape: 'cluster',
    radius: 1.6,
    count: [4, 7],
    cooldown: 0.3,
    circle: 2,
  },
  starbell: {
    key: 'starbell',
    pose: 'pinky',
    sigil: '🤙',
    name: 'Sternenglocke',
    gloss: 'bells that keep a little light',
    species: 'starbell',
    hue: 0x9ff2ff,
    shape: 'cluster',
    radius: 1.7,
    count: [6, 9],
    cooldown: 0.3,
    circle: 2.2,
  },
  heavenlily: {
    key: 'heavenlily',
    pose: 'open_palm',
    sigil: '✋',
    name: 'Himmelslilie',
    gloss: 'hold an open palm, then let go — the whole field blooms',
    species: null, // everything
    hue: 0xfff0b8,
    shape: 'wave',
    radius: 22,
    count: [40, 110],
    cooldown: 0.6,
    circle: 5,
  },
  wither: {
    key: 'wither',
    pose: 'thumbs_down',
    sigil: '👎',
    name: 'Verwelken',
    gloss: 'let a patch of flowers go',
    species: null,
    hue: 0xc9b9a6,
    shape: 'wither',
    radius: 3.4,
    count: [0, 0],
    cooldown: 0.35,
    circle: 2.4,
  },
};

export const SPELL_ORDER = [
  'forgetmenot',
  'lily',
  'rose',
  'lavender',
  'sunflower',
  'starbell',
  'heavenlily',
  'wither',
];

/** pose name → spell, for the gesture engine's output. */
export const SPELL_BY_POSE = Object.fromEntries(
  Object.values(SPELLS).map((spell) => [spell.pose, spell]),
);

export class Spellbook {
  constructor({ field, effects, groundHeight }) {
    this.field = field;
    this.effects = effects;
    this.groundHeight = groundHeight || (() => 0);
    this.queue = [];
    this.lastCast = {};
    this.now = 0;
    this.planted = 0;
  }

  /** Run `fn` in `delay` seconds. */
  _later(delay, fn) {
    this.queue.push({ at: this.now + delay, fn });
  }

  /** Drop every scheduled job and every cooldown. Used after the warm-up. */
  reset() {
    this.queue.length = 0;
    this.lastCast = {};
    this.planted = 0;
    this.now = 0;
  }

  ready(key, now) {
    const spell = SPELLS[key];
    return spell && now - (this.lastCast[key] || -99) >= spell.cooldown;
  }

  /**
   * Cast a spell at a point on the ground.
   * `power` is 0..1 and only matters for the spells that charge.
   */
  cast(key, { aim, origin, power = 1, now = this.now }) {
    const spell = SPELLS[key];
    if (!spell || !this.ready(key, now)) return null;
    this.lastCast[key] = now;
    this.now = now;

    const { effects } = this;
    const y = this.groundHeight(aim.x, aim.z);
    const target = { x: aim.x, y, z: aim.z };

    const scale = spell.shape === 'wave' ? 0.55 + power * 0.9 : 0.85 + power * 0.3;
    const travel = 0.38;

    // 1. the circle opens under the mark
    effects.circle(target, spell.hue, {
      radius: spell.circle * scale,
      life: 1.3 + power * 0.5,
      spin: 0.7 + power,
    });

    // 2. light leaves the crystal
    if (origin) {
      effects.stream(origin, target, spell.hue, {
        count: spell.shape === 'wave' ? 48 : 26,
        time: travel,
      });
    }

    // 3. the flowers answer
    if (spell.shape === 'wither') {
      this._later(travel * 0.7, () => {
        const tint = this.field.colorNear(aim.x, aim.z, spell.radius) ?? spell.hue;
        const hit = this.field.wither(aim.x, aim.z, spell.radius, this.now);
        if (hit) {
          effects.burst(_v.set(aim.x, y + 0.3, aim.z), tint, { count: 18, spread: spell.radius * 0.5, power: 1.1 });
          effects.ring(target, spell.hue, { radius: spell.radius, life: 0.8 });
        }
      });
      return spell;
    }

    const [lo, hi] = spell.count;
    const count = Math.round(lo + (hi - lo) * (spell.shape === 'wave' ? power : Math.random()));
    const points = this._layout(spell, aim, count, power);

    for (const point of points) {
      const delay = travel + point.delay;
      const record = this.field.plant(point.species, point.x, point.z, {
        scale: point.scale,
        delay,
        now,
      });
      if (!record) continue;
      this.planted++;
      // Sparks at the moment it opens, in the flower's own colour.
      this._later(delay + 0.12, () => {
        effects.bloomSpark(
          point.x,
          this.groundHeight(point.x, point.z) + 0.1,
          point.z,
          record.color,
          point.species === 'sunflower' ? 9 : 6,
        );
      });
    }

    if (spell.shape === 'wave') {
      effects.ring(target, spell.hue, { radius: spell.radius * power + 4, life: 1.5 });
      this._later(0.18, () => effects.ring(target, 0xffffff, { radius: spell.radius * power * 0.6 + 3, life: 1.1 }));
    } else if (spell.shape === 'ring' || spell.shape === 'patch') {
      effects.ring(target, spell.hue, { radius: spell.radius * scale + 1, life: 1 });
    }

    return spell;
  }

  /** Where this spell's blooms go, and in what order they open. */
  _layout(spell, aim, count, power) {
    const points = [];
    const random = Math.random;
    const radius = spell.radius * (spell.shape === 'wave' ? 1 : 0.85 + power * 0.4);

    switch (spell.shape) {
      case 'ring': {
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + random() * 0.18;
          const r = radius * (0.82 + random() * 0.3);
          points.push({
            species: spell.species,
            x: aim.x + Math.cos(a) * r,
            z: aim.z + Math.sin(a) * r,
            // opening around the circle, like a wick catching
            delay: (i / count) * 0.5,
            scale: 0.9 + random() * 0.25,
          });
        }
        // a couple in the middle so it is a garden, not a wreath
        for (let i = 0; i < 3; i++) {
          const a = random() * Math.PI * 2;
          const r = random() * radius * 0.4;
          points.push({
            species: spell.species,
            x: aim.x + Math.cos(a) * r,
            z: aim.z + Math.sin(a) * r,
            delay: 0.45 + random() * 0.25,
            scale: 0.85 + random() * 0.2,
          });
        }
        break;
      }

      case 'band': {
        // a strip running away from the mage, through the aim point
        const dir = Math.atan2(aim.z - (aim.fromZ ?? 0), aim.x - (aim.fromX ?? 0));
        const length = radius * 3.2;
        for (let i = 0; i < count; i++) {
          const t = i / (count - 1 || 1);
          const along = (t - 0.5) * length;
          const across = (random() - 0.5) * radius * 1.5;
          points.push({
            species: spell.species,
            x: aim.x + Math.cos(dir) * along - Math.sin(dir) * across,
            z: aim.z + Math.sin(dir) * along + Math.cos(dir) * across,
            delay: t * 0.6,
            scale: 0.85 + random() * 0.35,
          });
        }
        break;
      }

      case 'wave': {
        // concentric rings of mixed species, opening outward
        const rings = Math.max(3, Math.round(3 + power * 5));
        let placed = 0;
        for (let r = 1; r <= rings && placed < count; r++) {
          const ringRadius = (r / rings) * radius * (0.35 + power * 0.65);
          const perRing = Math.max(5, Math.round((count / rings) * (0.6 + r / rings)));
          for (let i = 0; i < perRing && placed < count; i++, placed++) {
            const a = (i / perRing) * Math.PI * 2 + r * 0.7 + random() * 0.3;
            const rr = ringRadius * (0.86 + random() * 0.28);
            points.push({
              species: SPECIES_KEYS[(random() * SPECIES_KEYS.length) | 0],
              x: aim.x + Math.cos(a) * rr,
              z: aim.z + Math.sin(a) * rr,
              delay: (r / rings) * (0.7 + power * 0.7) + random() * 0.12,
              scale: 0.8 + random() * 0.45,
            });
          }
        }
        break;
      }

      case 'patch':
      case 'cluster':
      default: {
        for (let i = 0; i < count; i++) {
          // sqrt scatter: even across the patch, not piled in the middle
          const a = random() * Math.PI * 2;
          const r = Math.sqrt(random()) * radius;
          points.push({
            species: spell.species,
            x: aim.x + Math.cos(a) * r,
            z: aim.z + Math.sin(a) * r,
            delay: (r / radius) * 0.32 + random() * 0.14,
            scale: 0.85 + random() * 0.35,
          });
        }
        break;
      }
    }
    return points;
  }

  update(now) {
    this.now = now;
    if (!this.queue.length) return;
    const due = [];
    this.queue = this.queue.filter((job) => {
      if (job.at <= now) {
        due.push(job);
        return false;
      }
      return true;
    });
    for (const job of due) job.fn();
  }
}

/** What the spell list in the corner shows. */
export function spellbookEntries() {
  return SPELL_ORDER.map((key) => {
    const spell = SPELLS[key];
    const species = spell.species ? SPECIES[spell.species] : null;
    return {
      key,
      pose: spell.pose,
      sigil: spell.sigil,
      name: spell.name,
      gloss: spell.gloss,
      hue: spell.hue,
      label: species ? species.label : key === 'heavenlily' ? 'Every flower' : 'Undo',
    };
  });
}
