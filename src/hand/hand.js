/**
 * Hand landmark geometry and static pose classification.
 *
 * This is a port of the Gesture Reader's hand.py, so a hand shape means the
 * same thing in the reader and in the game. MediaPipe gives 21 landmarks per
 * hand twice over: normalised image coordinates (used for *where* the hand is)
 * and metric "world" coordinates centred on the hand (used for *what shape* it
 * is, because they do not change with distance from the camera).
 *
 * Two poses are new here: HORNS (index and little finger out) and PINKY (the
 * little finger alone), which the reader has no use for but the game does.
 */

export const WRIST = 0;
export const THUMB_CMC = 1;
export const THUMB_MCP = 2;
export const THUMB_IP = 3;
export const THUMB_TIP = 4;
export const INDEX_MCP = 5;
export const INDEX_PIP = 6;
export const INDEX_DIP = 7;
export const INDEX_TIP = 8;
export const MIDDLE_MCP = 9;
export const MIDDLE_PIP = 10;
export const MIDDLE_DIP = 11;
export const MIDDLE_TIP = 12;
export const RING_MCP = 13;
export const RING_PIP = 14;
export const RING_DIP = 15;
export const RING_TIP = 16;
export const PINKY_MCP = 17;
export const PINKY_PIP = 18;
export const PINKY_DIP = 19;
export const PINKY_TIP = 20;

const LONG_FINGERS = {
  index: [INDEX_PIP, INDEX_TIP],
  middle: [MIDDLE_PIP, MIDDLE_TIP],
  ring: [RING_PIP, RING_TIP],
  pinky: [PINKY_PIP, PINKY_TIP],
};

export const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

export const Pose = {
  NONE: 'none',
  FIST: 'fist',
  POINT: 'point',
  PEACE: 'peace',
  THREE: 'three',
  OPEN_PALM: 'open_palm',
  PINCH: 'pinch',
  THUMBS_UP: 'thumbs_up',
  THUMBS_DOWN: 'thumbs_down',
  HORNS: 'horns',
  PINKY: 'pinky',
  OTHER: 'other',
};

export const POSE_LABELS = {
  [Pose.NONE]: 'No hand',
  [Pose.FIST]: '✊ Fist',
  [Pose.POINT]: '☝️ Point',
  [Pose.PEACE]: '✌️ V sign',
  [Pose.THREE]: '3️⃣ Three fingers',
  [Pose.OPEN_PALM]: '✋ Open palm',
  [Pose.PINCH]: '🤏 Pinch',
  [Pose.THUMBS_UP]: '👍 Thumbs up',
  [Pose.THUMBS_DOWN]: '👎 Thumbs down',
  [Pose.HORNS]: '🤘 Horns',
  [Pose.PINKY]: '🤙 Little finger',
  [Pose.OTHER]: '🖐 (unknown)',
};

/** Same numbers as the reader's GestureConfig, in the same units. */
export const defaultConfig = {
  fingerExtendedRatio: 1.2,
  thumbExtendedRatio: 1.0,
  thumbVertical: 0.6,
  // Loosened from the reader's 0.30/0.45: a pinch is the hardest pose to read
  // reliably, so it is easier to start and harder to lose by accident.
  pinchOn: 0.36,
  pinchOff: 0.54,

  stableFrames: 3,
  lostGraceS: 0.25,
  smoothing: 0.45,
};

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * Turn one frame of landmarks into the handful of numbers the classifier needs.
 * Distances come out in palm lengths, so hand size and distance drop out.
 */
export function measure(hand, cfg = defaultConfig) {
  const w = hand.world;
  const palm = Math.max(dist(w[WRIST], w[MIDDLE_MCP]), 1e-6);

  const ratio = {};
  const extended = {};
  for (const [name, [pip, tip]] of Object.entries(LONG_FINGERS)) {
    const r = dist(w[WRIST], w[tip]) / Math.max(dist(w[WRIST], w[pip]), 1e-6);
    ratio[name] = r;
    extended[name] = r > cfg.fingerExtendedRatio;
  }

  const thumbRatio = dist(w[THUMB_TIP], w[PINKY_MCP]) / palm;
  extended.thumb = thumbRatio > cfg.thumbExtendedRatio;

  // Thumb direction on screen, with x stretched by the aspect so the angle is true.
  const m = hand.image[THUMB_MCP];
  const t = hand.image[THUMB_TIP];
  const dx = (t[0] - m[0]) * hand.aspect;
  const dy = t[1] - m[1];
  const len = Math.hypot(dx, dy) || 1e-6;

  return {
    palm,
    extended,
    ratio,
    thumbRatio,
    pinch: dist(w[THUMB_TIP], w[INDEX_TIP]) / palm,
    thumbDir: [dx / len, dy / len],
    count: extended.index + extended.middle + extended.ring + extended.pinky,
  };
}

/**
 * Map one frame's hand shape to a pose.
 * `pinching` should be true when the last stable pose was a pinch; releasing
 * one then needs a wider gap than starting it, which stops the flicker.
 */
export function classify(m, cfg = defaultConfig, pinching = false) {
  const threshold = pinching ? cfg.pinchOff : cfg.pinchOn;
  // In a fist the curled index tip ends up near the thumb, so a pinch also
  // needs the index finger to be at least partly open.
  if (m.pinch < threshold && m.ratio.index > 0.8) return Pose.PINCH;

  const { index, middle, ring, pinky } = m.extended;
  const count = m.count;

  if (count === 0) {
    if (m.extended.thumb && Math.abs(m.thumbDir[1]) >= cfg.thumbVertical) {
      return m.thumbDir[1] < 0 ? Pose.THUMBS_UP : Pose.THUMBS_DOWN;
    }
    return Pose.FIST;
  }
  if (count === 4) return Pose.OPEN_PALM;
  if (index && count === 1) return Pose.POINT;
  // Little finger alone — with or without the thumb out, so both the "pinky
  // up" and the "call me" shape read the same. Counted, not measured, which is
  // why it holds where a pinch does not.
  if (pinky && count === 1) return Pose.PINKY;
  if (index && pinky && count === 2) return Pose.HORNS;
  if (index && middle && count === 2) return Pose.PEACE;
  if (index && middle && ring && !pinky) return Pose.THREE;
  return Pose.OTHER;
}
