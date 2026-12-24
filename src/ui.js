/**
 * The overlay: the spell list, the hand window, the cast banner and the title
 * gate. The list is the important part — the whole game is knowing which shape
 * your hand should make, so every spell is on screen all the time, and the one
 * you are casting lights up.
 */

import { POSE_LABELS, HAND_CONNECTIONS, Pose } from './hand/hand.js';

const POSE_COLOR = {
  [Pose.POINT]: '#6fb6ef',
  [Pose.PINCH]: '#f7b2c6',
  [Pose.PEACE]: '#f4788f',
  [Pose.THREE]: '#b79ae8',
  [Pose.HORNS]: '#f4788f',
  [Pose.PINKY]: '#8ff0ff',
  [Pose.THUMBS_UP]: '#f7c42e',
  [Pose.THUMBS_DOWN]: '#c3b4a4',
  [Pose.OPEN_PALM]: '#ffe79a',
  [Pose.FIST]: '#ef7676',
};
const POSE_DEFAULT = '#dfe8f0';

const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;

export class UI {
  constructor() {
    this.hud = document.getElementById('hud');
    this.spellsEl = document.getElementById('spells');
    this.tallyEl = document.querySelector('#tally .n');
    this.poseEl = document.querySelector('#hand .pose');
    this.meterEl = document.querySelector('#hand .meter i');
    this.handCard = document.getElementById('hand');
    this.castEl = document.getElementById('cast');
    this.castName = document.querySelector('#cast .name');
    this.castGloss = document.querySelector('#cast .gloss');
    this.castBar = document.querySelector('#cast .charge i');
    this.toastEl = document.getElementById('toast');
    this.video = document.getElementById('cam');
    this.canvas = document.getElementById('skeleton');
    this.ctx = this.canvas.getContext('2d');

    this.gateEl = document.getElementById('gate');
    this.gateNote = document.getElementById('gate-note');
    this.gateErr = document.getElementById('gate-err');
    this.beginBtn = document.getElementById('begin');

    this.rows = {};
    this._toastTimer = 0;
    this._castTimer = 0;
  }

  // ------------------------------------------------------------ title gate

  gate(note) {
    this.gateNote.innerHTML = note;
  }

  gateError(message) {
    this.gateErr.textContent = message;
  }

  ready(label = 'Begin') {
    this.beginBtn.disabled = false;
    this.beginBtn.textContent = label;
  }

  onBegin(fn) {
    this.beginBtn.addEventListener('click', fn, { once: true });
  }

  hideGate() {
    this.gateEl.classList.add('gone');
    setTimeout(() => {
      this.gateEl.style.display = 'none';
    }, 900);
  }

  // ------------------------------------------------------------ spell list

  setSpellbook(entries) {
    this.spellsEl.innerHTML = '';
    for (const entry of entries) {
      const row = document.createElement('div');
      row.className = 'spell';
      row.innerHTML = `
        <span class="sigil">${entry.sigil}</span>
        <span>
          <span class="name">${entry.name}</span><br />
          <span class="what">${entry.label} — ${entry.gloss}</span>
        </span>
        <span class="dot" style="color:${hex(entry.hue)}"></span>`;
      this.spellsEl.appendChild(row);
      this.rows[entry.pose] = row;
    }
  }

  /** Light the row for the pose the hand is holding. */
  highlight(pose) {
    for (const [key, row] of Object.entries(this.rows)) {
      row.classList.toggle('active', key === pose);
    }
  }

  // ----------------------------------------------------------- hand window

  setPose(pose, hold, { paused = false, tracked = false } = {}) {
    const label = paused ? '✊ magic resting' : POSE_LABELS[pose] || POSE_LABELS[Pose.NONE];
    if (this.poseEl.textContent !== label) this.poseEl.textContent = label;
    this.meterEl.style.width = `${Math.round(Math.min(hold, 1) * 100)}%`;
    this.handCard.classList.toggle('paused', paused);
    this.handCard.style.setProperty('--seen', tracked ? 1 : 0.5);
  }

  /** The skeleton over the camera picture. */
  drawHand(hands, pose, cursor) {
    const { ctx, canvas } = this;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    const color = POSE_COLOR[pose] || POSE_DEFAULT;

    for (const hand of hands || []) {
      const pts = hand.image.map(([x, y]) => [x * w, y * h]);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (const [a, b] of HAND_CONNECTIONS) {
        ctx.moveTo(pts[a][0], pts[a][1]);
        ctx.lineTo(pts[b][0], pts[b][1]);
      }
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      for (const [x, y] of pts) {
        ctx.beginPath();
        ctx.arc(x, y, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (cursor) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cursor[0] * w, cursor[1] * h, 9, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // ----------------------------------------------------------- cast banner

  /** Name of the spell being charged or just cast. */
  setCast(spell, { charge = 0, held = false } = {}) {
    if (!spell) {
      this.castEl.classList.remove('on');
      return;
    }
    this.castEl.classList.add('on');
    this.castName.textContent = spell.name;
    this.castName.style.color = hex(spell.hue);
    this.castGloss.textContent = spell.gloss;
    this.castBar.style.width = `${Math.round(Math.min(charge, 1) * 100)}%`;
    this.castBar.parentElement.style.opacity = held ? 1 : 0;
    clearTimeout(this._castTimer);
    if (!held) {
      this._castTimer = setTimeout(() => this.castEl.classList.remove('on'), 1800);
    }
  }

  toast(text, color) {
    this.toastEl.textContent = text;
    if (color) this.toastEl.style.color = color;
    this.toastEl.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.toastEl.classList.remove('show'), 1500);
  }

  setTally(n) {
    const text = String(n);
    if (this.tallyEl.textContent !== text) this.tallyEl.textContent = text;
  }

  /** Something threw. Say so on screen rather than freezing behind the card. */
  fatal(error) {
    this.gateEl.style.display = 'grid';
    this.gateEl.classList.remove('gone');
    this.gateNote.innerHTML = 'The meadow stopped.';
    this.gateErr.textContent = `${error?.message || error} — press F12 for the details.`;
    this.beginBtn.disabled = false;
    this.beginBtn.textContent = 'Reload';
    this.beginBtn.onclick = () => location.reload();
  }

  toggleHud() {
    this.hud.classList.toggle('hidden');
  }
}
