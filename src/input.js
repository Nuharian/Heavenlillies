/**
 * Keyboard and mouse.
 *
 * The camera is third person, so the mouse is a camera gesture: drag to swing
 * the view around her shoulder, wheel to pull in or back off. Every spell also
 * has a key, which makes the game playable while the camera is busy and makes
 * it easy to check a flower without holding a pose. T walks the clock round
 * (dawn, noon, dusk, moonlight) and Y walks the year round (spring, summer,
 * autumn, winter).
 */

const MOVE_KEYS = {
  KeyW: 'forward', ArrowUp: 'forward',
  KeyS: 'back', ArrowDown: 'back',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
};

/** Keys 1-8 cast the spells in the order the book lists them. */
export const SPELL_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8'];

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.move = { forward: 0, back: 0, left: 0, right: 0 };
    this.run = false;

    // Third-person rig: where the camera sits relative to her.
    this.orbit = { yaw: Math.PI * 0.08, pitch: 0.3, distance: 7.2 };
    this.pointer = { x: 0.5, y: 0.5, inside: false };
    this.dragging = false;
    this.handlers = {};

    this._bindMouse();
    this._bindKeys();
  }

  on(name, fn) {
    (this.handlers[name] ||= []).push(fn);
  }

  _fire(name, ...args) {
    for (const fn of this.handlers[name] || []) fn(...args);
  }

  _bindMouse() {
    const canvas = this.canvas;

    canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this._lastX = e.clientX;
      this._lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
      canvas.classList.add('dragging');
    });

    canvas.addEventListener('pointermove', (e) => {
      this.pointer.x = e.clientX / window.innerWidth;
      this.pointer.y = e.clientY / window.innerHeight;
      this.pointer.inside = true;
      if (!this.dragging) return;
      const dx = e.clientX - this._lastX;
      const dy = e.clientY - this._lastY;
      this._lastX = e.clientX;
      this._lastY = e.clientY;
      this.orbit.yaw -= dx * 0.0052;
      this.orbit.pitch = clamp(this.orbit.pitch + dy * 0.0038, -0.18, 1.15);
    });

    const release = (e) => {
      if (!this.dragging) return;
      this.dragging = false;
      canvas.releasePointerCapture?.(e.pointerId);
      canvas.classList.remove('dragging');
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', () => {
      this.pointer.inside = false;
    });

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.orbit.distance = clamp(this.orbit.distance + e.deltaY * 0.0045, 3.2, 15);
    }, { passive: false });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _bindKeys() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) {
        if (e.code === 'Space') e.preventDefault();
        return;
      }
      this.keys.add(e.code);

      if (MOVE_KEYS[e.code]) {
        this.move[MOVE_KEYS[e.code]] = 1;
        e.preventDefault();
      }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.run = true;

      const slot = SPELL_KEYS.indexOf(e.code);
      if (slot >= 0) this._fire('spellKey', slot);

      if (e.code === 'Space') {
        e.preventDefault();
        this._fire('chargeStart');
      }
      if (e.code === 'KeyT') this._fire('cycleDay');
      if (e.code === 'KeyY') this._fire('cycleSeason');
      if (e.code === 'KeyH') this._fire('toggleHud');
      if (e.code === 'KeyP') this._fire('togglePause');
      if (e.code === 'KeyX') this._fire('clearField');
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (MOVE_KEYS[e.code]) this.move[MOVE_KEYS[e.code]] = 0;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.run = false;
      if (e.code === 'Space') this._fire('chargeEnd');
    });

    // Let go of everything when the tab loses focus, or keys stick down.
    window.addEventListener('blur', () => {
      this.keys.clear();
      for (const k of Object.keys(this.move)) this.move[k] = 0;
      this.run = false;
      this._fire('chargeEnd');
    });
  }

  /** Movement as a direction in camera space: x is strafe, z is forward. */
  axis() {
    const x = this.move.right - this.move.left;
    const z = this.move.forward - this.move.back;
    const length = Math.hypot(x, z);
    return length > 1 ? { x: x / length, z: z / length } : { x, z };
  }
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
