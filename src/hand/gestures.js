/**
 * Turns a stream of hand frames into spell casts.
 *
 * Same machinery as the reader's gestures.py — a pose has to hold for a few
 * frames before it counts, a brief tracking dropout does not cancel what you
 * were doing, and hold gestures fire once and then repeat — but the outputs
 * are casts instead of page turns:
 *
 *   ☝️ point           forget-me-nots, repeating gently while you hold
 *   ✌️ V sign          lilies
 *   🤘 horns           roses
 *   3️⃣ three fingers   lavender
 *   🤙 little finger   starbells
 *   👍 thumbs up       sunflowers, repeating while you hold
 *   👎 thumbs down     lets a patch wither
 *   ✋ open palm       charges, and casts when you let go — both palms charge twice as fast
 *   ✊ fist (1s)       stops and starts the magic
 *
 * A pinch casts nothing. It is the one pose read from a distance rather than
 * from which fingers are straight, and it let go too often to trust a spell to.
 */

import { INDEX_TIP, MIDDLE_MCP, Pose, THUMB_TIP, WRIST, classify, defaultConfig, measure } from './hand.js';

export const gestureConfig = {
  ...defaultConfig,

  // point: a small cluster every so often while you hold it
  pointRepeatS: 0.3,

  // hold-then-repeat poses
  castHoldS: 0.3,
  castRepeatS: 1.0,
  witherHoldS: 0.26,
  witherRepeatS: 0.5,
  thumbRepeatS: 0.75,

  // open palm: seconds to a full charge
  chargeS: 1.7,
  chargeMin: 0.12,

  pauseHoldS: 1.0,
};

/** How each pose behaves once it is stable. */
const MODES = {
  [Pose.POINT]: { kind: 'repeat', hold: 'castHoldS', repeat: 'pointRepeatS', spell: 'point' },
  [Pose.PEACE]: { kind: 'repeat', hold: 'castHoldS', repeat: 'castRepeatS', spell: 'peace' },
  [Pose.THREE]: { kind: 'repeat', hold: 'castHoldS', repeat: 'castRepeatS', spell: 'three' },
  [Pose.HORNS]: { kind: 'repeat', hold: 'castHoldS', repeat: 'castRepeatS', spell: 'horns' },
  [Pose.THUMBS_UP]: { kind: 'repeat', hold: 'castHoldS', repeat: 'thumbRepeatS', spell: 'thumbs_up' },
  [Pose.THUMBS_DOWN]: { kind: 'repeat', hold: 'witherHoldS', repeat: 'witherRepeatS', spell: 'thumbs_down' },
  [Pose.PINKY]: { kind: 'repeat', hold: 'castHoldS', repeat: 'castRepeatS', spell: 'pinky' },
  [Pose.OPEN_PALM]: { kind: 'charge', spell: 'open_palm' },
  [Pose.FIST]: { kind: 'pause' },
};

export class GestureEngine {
  constructor(cfg = {}) {
    this.cfg = { ...gestureConfig, ...cfg };
    this.paused = false;
    this.reset();
  }

  reset() {
    this.pose = Pose.NONE;
    this._candidate = Pose.NONE;
    this._candidateCount = 0;
    this._lastSeen = -Infinity;
    this._enter(Pose.NONE, 0);
  }

  _enter(pose, t) {
    this.pose = pose;
    this._since = t;
    this._fired = false;
    this._nextRepeat = Infinity;
    this._anchor = null;
    this._smooth = null;
    this._charge = 0;
    // Must be reset with the pose: a stale timestamp here would make the next
    // open palm charge fully on its first frame.
    this._lastCharge = t;
  }

  /**
   * @param {Array} hands  zero, one or two hand frames from the tracker
   * @param {number} t      seconds, monotonic
   */
  update(hands, t) {
    const cfg = this.cfg;
    const out = {
      pose: Pose.NONE,
      cursor: this._smooth,
      hold: 0,
      charge: 0,
      paused: this.paused,
      tracked: false,
      events: [],
      metrics: null,
      hands: hands || [],
    };

    // The nearest hand leads; the second one only adds power to a charge.
    const list = (hands || []).filter(Boolean);
    const hand = list.length
      ? list.reduce((a, b) => (palmSpan(b) > palmSpan(a) ? b : a))
      : null;

    let raw;
    if (hand) {
      this._lastSeen = t;
      out.tracked = true;
      out.metrics = measure(hand, cfg);
      raw = classify(out.metrics, cfg, this.pose === Pose.PINCH);
    } else if (t - this._lastSeen <= cfg.lostGraceS) {
      raw = this.pose; // brief dropout: carry on
    } else {
      raw = Pose.NONE;
    }

    // Both palms open makes the charge build twice as fast.
    let boost = 1;
    if (list.length === 2 && raw === Pose.OPEN_PALM) {
      const second = list.find((h) => h !== hand);
      if (second && classify(measure(second, cfg), cfg) === Pose.OPEN_PALM) boost = 2;
    }

    if (raw === this.pose) {
      this._candidate = raw;
      this._candidateCount = 0;
    } else {
      if (raw === this._candidate) this._candidateCount++;
      else {
        this._candidate = raw;
        this._candidateCount = 1;
      }
      if (raw === Pose.NONE || this._candidateCount >= cfg.stableFrames) {
        this._switch(raw, t, out);
      }
    }

    if (hand) this._run(hand, t, boost, out);

    out.pose = this.pose;
    out.paused = this.paused;
    out.cursor = this._smooth;
    out.boost = boost;
    return out;
  }

  /** Leaving an open palm is itself a cast: the charge goes off when you let go. */
  _switch(next, t, out) {
    const cfg = this.cfg;
    const leaving = MODES[this.pose];

    if (leaving && leaving.kind === 'charge' && this._charge >= cfg.chargeMin) {
      out.events.push({ type: 'cast', spell: leaving.spell, power: Math.min(this._charge, 1), release: true });
    }
    this._enter(next, t);
  }

  _track(point) {
    const a = this.cfg.smoothing;
    if (!this._smooth) this._smooth = point.slice();
    else {
      this._smooth[0] += a * (point[0] - this._smooth[0]);
      this._smooth[1] += a * (point[1] - this._smooth[1]);
    }
    if (!this._anchor) this._anchor = this._smooth.slice();
    return this._smooth;
  }

  _run(hand, t, boost, out) {
    const cfg = this.cfg;
    const mode = MODES[this.pose];

    // Where this pose points: the fingertip for the aiming poses, the pinch
    // itself for a pinch, the middle of the palm otherwise.
    let point;
    if (this.pose === Pose.PINCH) {
      const a = hand.image[THUMB_TIP];
      const b = hand.image[INDEX_TIP];
      point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    } else if (this.pose === Pose.POINT || this.pose === Pose.PEACE || this.pose === Pose.THREE || this.pose === Pose.HORNS) {
      point = [hand.image[INDEX_TIP][0], hand.image[INDEX_TIP][1]];
    } else {
      const w = hand.image[WRIST];
      const m = hand.image[MIDDLE_MCP];
      point = [(w[0] + m[0]) / 2, (w[1] + m[1]) / 2];
    }
    this._track(point);

    if (!mode) return;
    if (this.paused && mode.kind !== 'pause') return;

    const held = t - this._since;

    switch (mode.kind) {
      case 'repeat': {
        const holdS = cfg[mode.hold];
        const repeatS = cfg[mode.repeat];
        if (!this._fired) {
          out.hold = Math.min(held / holdS, 1);
          if (held >= holdS) {
            out.events.push({ type: 'cast', spell: mode.spell, power: 1 });
            this._fired = true;
            this._nextRepeat = t + repeatS;
          }
        } else {
          out.hold = 1;
          if (t >= this._nextRepeat) {
            out.events.push({ type: 'cast', spell: mode.spell, power: 1 });
            this._nextRepeat += repeatS;
          }
        }
        break;
      }

      case 'charge': {
        this._charge = Math.min(this._charge + (boost * (t - (this._lastCharge ?? t))) / cfg.chargeS, 1);
        this._lastCharge = t;
        out.charge = this._charge;
        out.hold = this._charge;
        break;
      }

      case 'pause': {
        out.hold = Math.min(held / cfg.pauseHoldS, 1);
        if (!this._fired && held >= cfg.pauseHoldS) {
          this.paused = !this.paused;
          this._fired = true;
          out.events.push({ type: 'pause', paused: this.paused });
        }
        break;
      }

      default:
        break;
    }
  }
}

/** Rough on-screen size of a hand — the nearer hand wins the lead. */
function palmSpan(hand) {
  const w = hand.image[WRIST];
  const m = hand.image[MIDDLE_MCP];
  return Math.hypot(w[0] - m[0], w[1] - m[1]);
}
